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
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

module.exports = async function handler(req, res) {
  applyCors(req, res);
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const authHeader = String(req.headers?.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token) {
    return res.status(401).json({ ok: false, authenticated: false });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey) {
    return res.status(500).json({ ok: false, error: 'Λείπουν ρυθμίσεις Supabase στο Vercel.' });
  }

  try {
    const baseUrl = supabaseUrl.replace(/\/+$/, '');
    const uRes = await fetch(`${baseUrl}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
        Accept: 'application/json'
      }
    });

    if (!uRes.ok) {
      return res.status(401).json({ ok: false, authenticated: false });
    }

    const user = await uRes.json().catch(() => ({}));
    return res.status(200).json({
      ok: true,
      authenticated: true,
      user_id: user?.id || null,
      email: user?.email || null
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err?.message || 'Σφάλμα διακομιστή.' });
  }
};
