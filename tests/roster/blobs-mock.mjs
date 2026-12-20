const stores = (globalThis.__stores ||= {});
export function getStore(o) {
  const name = typeof o === "string" ? o : o.name;
  const m = (stores[name] ||= new Map());
  return {
    async get(k, opt) { if (!m.has(k)) return null; const v = m.get(k); return opt && opt.type === "json" ? JSON.parse(v) : v; },
    async setJSON(k, v) { m.set(k, JSON.stringify(v)); },
    async set(k, v) { m.set(k, v); },
    async delete(k) { m.delete(k); },
    async list(o2) { const p = (o2 && o2.prefix) || ""; return { blobs: [...m.keys()].filter((k) => k.startsWith(p)).map((key) => ({ key })) }; },
  };
}
