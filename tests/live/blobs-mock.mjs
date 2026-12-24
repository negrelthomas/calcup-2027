// In memory stand in for @netlify/blobs with the etag checks the live function relies on.
const stores = (globalThis.__stores ||= {});
export function getStore(o) {
  const name = typeof o === "string" ? o : o.name;
  const m = (stores[name] ||= new Map());
  let n = 0;
  return {
    async get(k, opt) { if (!m.has(k)) return null; const v = m.get(k).v; return opt && opt.type === "json" ? JSON.parse(v) : v; },
    async getWithMetadata(k, opt) { if (!m.has(k)) return null; const x = m.get(k); return { data: opt && opt.type === "json" ? JSON.parse(x.v) : x.v, etag: x.e }; },
    async setJSON(k, v, opt = {}) {
      const cur = m.get(k);
      if (opt.onlyIfNew && cur) return { modified: false };
      if (opt.onlyIfMatch && (!cur || cur.e !== opt.onlyIfMatch)) return { modified: false };
      m.set(k, { v: JSON.stringify(v), e: "e" + ++n + Math.random() }); return { modified: true };
    },
    async delete(k) { m.delete(k); },
  };
}
