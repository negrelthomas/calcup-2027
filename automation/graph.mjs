// Production reader: Microsoft Graph (app-only). Returns { "Sheet": rows[][] } like readLocal.
const G="https://graph.microsoft.com/v1.0";
async function token(){
  const {TENANT_ID,CLIENT_ID,CLIENT_SECRET}=process.env;
  const r=await fetch(`https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`,{
    method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({client_id:CLIENT_ID,client_secret:CLIENT_SECRET,scope:"https://graph.microsoft.com/.default",grant_type:"client_credentials"})});
  if(!r.ok) throw new Error("token: "+r.status+" "+await r.text());
  return (await r.json()).access_token;
}
async function gget(tok,url){ const r=await fetch(G+url,{headers:{Authorization:"Bearer "+tok}}); if(!r.ok) throw new Error("GET "+url+" -> "+r.status+" "+await r.text()); return r.json(); }
async function locate(){
  const {SP_HOST,SP_SITE_PATH,SP_LIBRARY,SP_FILE}=process.env; // e.g. tenfinancialconsulting.sharepoint.com, /sites/Calcup, Calcup, 2027_Calcup Master File.xlsx
  const tok=await token();
  const site=await gget(tok,`/sites/${SP_HOST}:${SP_SITE_PATH}`);
  const drives=await gget(tok,`/sites/${site.id}/drives`);
  const drive=drives.value.find(d=>d.name===SP_LIBRARY)||drives.value[0];
  const item=await gget(tok,`/drives/${drive.id}/root:/${encodeURIComponent(SP_FILE)}`);
  return {tok, base:`/drives/${drive.id}/items/${item.id}/workbook`};
}
// Top left cell of each used range read (row and column numbers, 1 based), so writeGraph can turn
// an index into the values array back into a worksheet address.
export const START={};
export async function readGraph(sheetNames){
  const {tok,base}=await locate();
  const out={};
  for(const n of sheetNames){
    const ur=await gget(tok,`${base}/worksheets('${encodeURIComponent(n)}')/usedRange(valuesOnly=true)?$select=address,values`);
    out[n]=ur.values||[];
    const m=String(ur.address||"").match(/!\$?([A-Z]+)\$?(\d+)/); START[n]={ row:m?Number(m[2]):1, col:m?colNum(m[1]):1 };
  }
  return out;
}
const colNum=(L)=>L.split("").reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);
const colLet=(n)=>{ let s=""; while(n>0){ const m=(n-1)%26; s=String.fromCharCode(65+m)+s; n=Math.floor((n-1)/26); } return s; };
// writes = [{ sheet, r0, r1, c0, c1, values }] with r/c as indexes into the values that readGraph returned.
// Needs the app registration to hold Sites.ReadWrite.All (or Files.ReadWrite.All). Throws on the first refusal.
export async function writeGraph(writes){
  const {tok,base}=await locate();
  for(const w of writes){
    const st=START[w.sheet]; if(!st) throw new Error("sheet not read before writing: "+w.sheet);
    w.start=st;
    const addr=colLet(w.start.col+w.c0)+(w.start.row+w.r0)+":"+colLet(w.start.col+w.c1)+(w.start.row+w.r1);
    const r=await fetch(G+`${base}/worksheets('${encodeURIComponent(w.sheet)}')/range(address='${addr}')`,{method:"PATCH",
      headers:{Authorization:"Bearer "+tok,"Content-Type":"application/json"},body:JSON.stringify({values:w.values})});
    if(!r.ok) throw new Error("PATCH "+w.sheet+"!"+addr+" -> "+r.status+" "+(await r.text()).slice(0,300));
  }
}
