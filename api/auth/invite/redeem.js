import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ valid: false, message: 'Method not allowed' });
  }

  const code = String(req.body?.code || '').trim();
  if (!code) {
    return res.status(400).json({ valid: false, message: 'Λείπει ο κωδικός πρόσκλησης.' });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({ valid: false, message: 'Λείπουν ρυθμίσεις Supabase στο Vercel.' });
  }

  try {
    const supabase = createClient(supabaseUrl, serviceKey);

    // Προσάρμοσε το όνομα πίνακα/στηλών αν το έχεις διαφορετικά στη Supabase
    const { data: invite, error } = await supabase
      .from('tenant_invites')
      .select('id, code, tenant_id, tenant_name, active, used_at, expires_at, needs_onboarding')
      .eq('code', code)
      .maybeSingle();

    if (error || !invite || invite.active === false) {
      return res.status(401).json({ valid: false, message: 'Μη έγκυρος κωδικός πρόσκλησης.' });
    }

    if (invite.expires_at && new Date(invite.expires_at) < new Date()) {
      return res.status(401).json({ valid: false, message: 'Ο κωδικός πρόσκλησης έχει λήξει.' });
    }

    return res.status(200).json({
      valid: true,
      tenant_id: invite.tenant_id,
      tenant_name: invite.tenant_name || 'ΝΕΟΣ ΕΝΟΙΚΙΑΣΤΗΣ',
      needs_onboarding: Boolean(invite.needs_onboarding)
    });
  } catch (err) {
    return res.status(500).json({ valid: false, message: err?.message || 'Σφάλμα διακομιστή.' });
  }
}
