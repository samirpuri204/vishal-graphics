/* invite-admin — the only place the service role key is ever used.
   Sends a Supabase invitation email so the person sets their own password; the
   panel never sees or handles anyone else's credentials. */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  );

  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return json({ error: 'You are not signed in.' }, 401);

  const { data: who } = await admin.auth.getUser(jwt);
  const caller = who?.user;
  if (!caller) return json({ error: 'Your session has expired. Please sign in again.' }, 401);

  const { data: me } = await admin
    .from('admin_users').select('role,is_active').eq('user_id', caller.id).maybeSingle();
  if (!me || !me.is_active || me.role !== 'owner') {
    return json({ error: 'Only an owner can send invitations.' }, 403);
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'Bad request.' }, 400); }

  const email = String(body.email || '').trim().toLowerCase();
  const role = ['editor', 'admin', 'owner'].includes(String(body.role)) ? String(body.role) : 'editor';
  const redirectTo = typeof body.redirectTo === 'string' ? body.redirectTo : undefined;

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return json({ error: 'That email address does not look right.' }, 400);
  }

  const { data: listed } = await admin
    .from('admin_users').select('user_id').eq('email', email).maybeSingle();
  if (listed) {
    await admin.from('admin_users').update({ role, is_active: true }).eq('user_id', listed.user_id);
    return json({ ok: true, already_member: true });
  }

  const { data: invited, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });

  if (error) {
    if (/already|exists|registered/i.test(error.message)) {
      const { data: list } = await admin.auth.admin.listUsers();
      const found = list?.users?.find((u) => (u.email || '').toLowerCase() === email);
      if (found) {
        await admin.from('admin_users').upsert(
          { user_id: found.id, email, role, is_active: true, note: 'invited' },
          { onConflict: 'user_id' });
        return json({ ok: true, already_member: true });
      }
    }
    return json({ error: error.message }, 400);
  }

  await admin.from('admin_users').upsert(
    { user_id: invited.user.id, email: invited.user.email || email, role, is_active: true, note: 'invited' },
    { onConflict: 'user_id' });

  return json({ ok: true });
});
