 const ALLOWED_ORIGINS = new Set([
  'https://sasdfgff.blogspot.com',
  'https://logintriton.blogspot.com',
  'https://triton-erp.vercel.app'
]);

function applyCors(req, res) {
  const origin = req.headers?.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

module.exports = async function handler(req, res) {
  applyCors(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ valid: false, message: 'Method not allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }

  const code = String(body?.code || '').trim();
  if (!code) {
    return res.status(400).json({ valid: false, message: 'Λείπει ο κωδικός πρόσκλησης.' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({ valid: false, message: 'Λείπουν ρυθμίσεις Supabase στο Vercel.' });
  }

  try {
    const baseUrl = supabaseUrl.replace(/\/+$/, '');
    const encodedCode = encodeURIComponent(code);
    const queryUrl =
      `${baseUrl}/rest/v1/tenant_invites` +
      `?code=eq.${encodedCode}` +
      `&select=code,tenant_id,expires_at,max_uses,used_count,active&limit=1`;

    const r = await fetch(queryUrl, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        Accept: 'application/json'
      }
    });

    const rows = await r.json().catch(() => null);
    if (!r.ok) {
      return res.status(500).json({ valid: false, message: 'Σφάλμα Supabase REST', details: rows });
    }

    const invite = Array.isArray(rows) ? rows[0] : null;
    if (!invite || invite.active !== true) {
      return res.status(401).json({ valid: false, message: 'Μη έγκυρος κωδικός πρόσκλησης.' });
    }

    if (invite.expires_at && new Date(invite.expires_at) < new Date()) {
      return res.status(401).json({ valid: false, message: 'Ο κωδικός πρόσκλησης έχει λήξει.' });
    }

    const used = Number(invite.used_count ?? 0);
    const max = invite.max_uses == null ? null : Number(invite.max_uses);
    if (max !== null && used >= max) {
      return res.status(409).json({ valid: false, message: 'Έχει συμπληρωθεί το όριο χρήσεων.' });
    }

    // Ατομικότερη αύξηση μετρητή στη Supabase REST (αποφεύγει race σε διπλό κλικ)
    const patchUrl =
      max !== null
        ? `${baseUrl}/rest/v1/tenant_invites?code=eq.${encodedCode}&active=is.true&used_count=lt.${max}`
        : `${baseUrl}/rest/v1/tenant_invites?code=eq.${encodedCode}&active=is.true`;

    const patchRes = await fetch(patchUrl, {
      method: 'PATCH',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
      },
      body: JSON.stringify({ used_count: used + 1 })
    });

    const updatedRows = await patchRes.json().catch(() => null);
    if (!patchRes.ok) {
      return res.status(500).json({ valid: false, message: 'Αποτυχία ενημέρωσης χρήσεων πρόσκλησης.' });
    }

    if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
      return res.status(409).json({ valid: false, message: 'Έχει συμπληρωθεί το όριο χρήσεων.' });
    }

    return res.status(200).json({
      valid: true,
      tenant_id: invite.tenant_id,
      tenant_name: invite.tenant_name || 'TRITON',
      needs_onboarding: false
    });
  } catch (err) {
    return res.status(500).json({ valid: false, message: err?.message || 'Σφάλμα διακομιστή.' });
  }
};
