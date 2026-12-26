module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }

  const email = String(body?.email || '').trim();
  const password = String(body?.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Απαιτείται email και κωδικός πρόσβασης.' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey) {
    return res.status(500).json({ error: 'Λείπουν ρυθμίσεις Supabase στο Vercel.' });
  }

  try {
    const baseUrl = supabaseUrl.replace(/\/+$/, '');
    const authRes = await fetch(`${baseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email, password })
    });

    const authData = await authRes.json().catch(() => ({}));
    if (!authRes.ok) {
      return res.status(authRes.status || 401).json({
        error: authData?.error_description || authData?.msg || 'Λάθος email ή κωδικός πρόσβασης.'
      });
    }

    const userId = authData?.user?.id;
    let tenantId = '';
    let tenantName = '';

    if (userId) {
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || anonKey;
      const mRes = await fetch(
        `${baseUrl}/rest/v1/tenant_members?user_id=eq.${encodeURIComponent(userId)}&select=tenant_id&limit=1`,
        {
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            Accept: 'application/json'
          }
        }
      );
      const members = await mRes.json().catch(() => []);
      if (Array.isArray(members) && members[0]?.tenant_id) {
        tenantId = members[0].tenant_id;
      }
    }

    return res.status(200).json({
      ok: true,
      email: authData?.user?.email || email,
      tenant_id: tenantId,
      tenant_name: tenantName,
      access_token: authData?.access_token
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Σφάλμα διακομιστή.' });
  }
};
