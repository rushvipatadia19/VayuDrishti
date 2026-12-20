/**
 * Idempotent seed helper for an ISOLATED DEMO Supabase project (never run against production!).
 * Requires: DEMO_SUPABASE_URL, DEMO_SUPABASE_SERVICE_ROLE_KEY
 * Usage:    DEMO_SUPABASE_URL=... DEMO_SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-demo.mjs
 */
import { createClient } from '@supabase/supabase-js';

const url = process.env.DEMO_SUPABASE_URL;
const key = process.env.DEMO_SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error('Missing DEMO_SUPABASE_URL or DEMO_SUPABASE_SERVICE_ROLE_KEY.');
  console.error('Refusing to fall back to production NEXT_PUBLIC_SUPABASE_URL.');
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const DEMO_USERS = [
  {
    email: 'resident@demo.vayudrishti.test',
    password: process.env.DEMO_RESIDENT_PASSWORD || 'VayuResident@26',
    role: 'resident',
    name: 'Aditi Sharma',
  },
  {
    email: 'officer@demo.vayudrishti.test',
    password: process.env.DEMO_OFFICER_PASSWORD || 'VayuOfficer@26',
    role: 'officer',
    name: 'Arjun Mehta',
  },
];

async function run() {
  for (const u of DEMO_USERS) {
    const { data, error } = await supabase.auth.admin.createUser({
      email: u.email,
      password: u.password,
      email_confirm: true,
      user_metadata: { full_name: u.name, is_demo: true },
    });
    if (error && !/already/i.test(error.message)) {
      console.error(`Failed creating ${u.email}:`, error.message);
      continue;
    }
    const uid = data?.user?.id;
    if (uid) {
      await supabase.from('profiles').upsert({ id: uid, email: u.email, display_name: u.name, role: u.role });
      console.log(`Seeded demo user: ${u.email} (${u.role})`);
    } else {
      console.log(`Demo user already exists: ${u.email}`);
    }
  }
  console.log('Demo auth bootstrap complete. Run supabase/demo/demo_schema.sql first if tables are missing.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
