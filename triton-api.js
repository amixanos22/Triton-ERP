window.TritonAPI = {
  list: (table, tenantId) =>
    fetch(`/api/records?table=${table}`, { headers: { "x-tenant-id": tenantId } }).then(r => r.json()),
  create: (table, tenantId, body) =>
    fetch(`/api/records?table=${table}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": tenantId },
      body: JSON.stringify(body),
    }).then(r => r.json()),
};
