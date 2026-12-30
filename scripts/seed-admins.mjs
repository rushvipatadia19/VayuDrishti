import { createClient } from '@supabase/supabase-js';

/**
 * Idempotent admin provisioning script.
 * Creates or promotes up to 3 separate admin accounts from server-only env vars.
 * Never hardcodes or prints passwords.
 *
 * Env vars required:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   ADMIN_1_EMAIL, ADMIN_1_PASSWORD
 *   ADMIN_2_EMAIL, ADMIN_2_PASSWORD
 *   ADMIN_3_EMAIL, ADMIN_3_PASSWORD
 *
 * Run:
 *   node --env-file=.env.local scripts/seed-admins.mjs
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const accounts = [1, 2, 3]
  .map((n) => ({
    slot: n,
    email: (process.env[`ADMIN_${n}_EMAIL`] || '').trim().toLowerCase(),
    password: process.env[`ADMIN_${n}_PASSWORD`] || '',
  }))
  .filter((a) => a.email);

if (accounts.length === 0) {
  console.error('No ADMIN_1_EMAIL / ADMIN_2_EMAIL / ADMIN_3_EMAIL env vars found.');
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function run() {
  for (const acct of accounts) {
    // Check if user already exists via admin listUsers pagination
    let existing = null;
    let page = 1;
    while (!existing) {
      const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 100 });
      if (error) throw error;
      existing = data.users.find((u) => (u.email || '').toLowerCase() === acct.email) || null;
      if (data.users.length < 100) break;
      page += 1;
    }

    let userId = existing?.id;
    if (!userId) {
      if (!acct.password || acct.password.length < 8) {
        console.error(`Slot ${acct.slot} (${acct.email}): skipped — password env var missing or < 8 chars.`);
        continue;
      }
      const { data, error } = await supabase.auth.admin.createUser({
        email: acct.email,
        password: acct.password,
        email_confirm: true,
        user_metadata: { full_name: `Admin ${acct.slot}` },
      });
      if (error) {
        console.error(`Slot ${acct.slot} (${acct.email}): createUser failed — ${error.message}`);
        continue;
      }
      userId = data.user.id;
      console.log(`Slot ${acct.slot} (${acct.email}): created user.`);
    } else {
      console.log(`Slot ${acct.slot} (${acct.email}): user already exists.`);
    }

    const { error: profErr } = await supabase
      .from('profiles')
      .upsert(
        { id: userId, email: acct.email, role: 'admin', is_demo: false },
        { onConflict: 'id' }
      );
    if (profErr) {
      console.error(`Slot ${acct.slot} (${acct.email}): profile promote failed — ${profErr.message}`);
      continue;
    }
    console.log(`Slot ${acct.slot} (${acct.email}): ensured role=admin.`);
  }
}

run().catch((err) => {
  console.error('seed-admins failed:', err.message || err);
  process.exit(1);
});
