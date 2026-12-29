/**
 * Admin-only CLI script to invite or promote VayuDrishti Officer / Admin accounts.
 * Requires server-only SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_URL.
 *
 * Usage:
 *   node --env-file=.env.local scripts/manage-officers.mjs --promote officer@example.gov.in
 *   node --env-file=.env.local scripts/manage-officers.mjs --promote admin@example.gov.in --role admin
 *   node --env-file=.env.local scripts/manage-officers.mjs --invite inspector@example.gov.in
 */
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const args = process.argv.slice(2);
const promoteIdx = args.indexOf('--promote');
const inviteIdx = args.indexOf('--invite');
const roleIdx = args.indexOf('--role');
const targetRole = roleIdx >= 0 && args[roleIdx + 1] === 'admin' ? 'admin' : 'officer';

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  if (promoteIdx >= 0 && args[promoteIdx + 1]) {
    const email = args[promoteIdx + 1].trim().toLowerCase();
    const { data: list, error: listErr } = await supabase.auth.admin.listUsers();
    if (listErr) throw listErr;
    const match = list.users.find((u) => (u.email || '').toLowerCase() === email);
    if (!match) {
      console.error(`No Supabase Auth user found for email: ${email}`);
      process.exit(1);
    }
    const { error } = await supabase
      .from('profiles')
      .upsert({
        id: match.id,
        email: match.email,
        display_name: match.user_metadata?.full_name || match.email?.split('@')[0] || 'Officer',
        role: targetRole,
        is_demo: false,
      });
    if (error) throw error;
    console.log(`Promoted ${email} (${match.id}) to role: ${targetRole}`);
    return;
  }

  if (inviteIdx >= 0 && args[inviteIdx + 1]) {
    const email = args[inviteIdx + 1].trim().toLowerCase();
    const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, {
      data: { invited_role: targetRole },
    });
    if (error) throw error;
    if (data.user) {
      await supabase.from('profiles').upsert({
        id: data.user.id,
        email,
        display_name: email.split('@')[0],
        role: targetRole,
        is_demo: false,
      });
    }
    console.log(`Invited ${email} with role: ${targetRole}`);
    return;
  }

  console.error('Usage: node --env-file=.env.local scripts/manage-officers.mjs (--promote <email> | --invite <email>) [--role officer|admin]');
  process.exit(1);
}

main().catch((err) => {
  console.error('Failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
