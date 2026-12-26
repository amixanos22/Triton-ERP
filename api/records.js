import { sbRequest } from "./_db.js";
const TABLES = new Set(["invoices", "eispraxeis", "pliromes", "customers", "branches"]);

export default async function handler(req, res) {
  const table = String(req.query.table || "");
  const tenantId = req.headers["x-tenant-id"];
  if (!TABLES.has(table)) return res.status(400).json({ error: "Bad table" });
  if (!tenantId) return res.status(401).json({ error: "Missing tenant" });

  try {
    if (req.method === "GET") {
      const rows = await sbRequest(`${table}?tenant_id=eq.${encodeURIComponent(tenantId)}`);
      return res.status(200).json(rows);
    }
    if (req.method === "POST") {
      const payload = { ...req.body, tenant_id: tenantId };
      const created = await sbRequest(table, { method: "POST", body: payload, prefer: "return=representation" });
      return res.status(201).json(created);
    }
    return res.status(405).end();
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.message, details: e.data || null });
  }
}
