// Seed script to create the initial System Admin account in Supabase.
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... ADMIN_PHONE=+2348000000000 ADMIN_PASSWORD=... node supabase/scripts/seed-admin.mjs

import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const rawPhone = process.env.ADMIN_PHONE || '+2348000000001';
const password = process.env.ADMIN_PASSWORD || 'FarmWiseAdmin123!';
const name = process.env.ADMIN_NAME || 'System Admin';

if (!url || !serviceKey) {
  console.error('Please set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const digits = rawPhone.replace(/\D/g, '');
const phone = rawPhone.startsWith('+') ? rawPhone : `+${digits}`;
const email = `phone_${digits}@farmwise.local`;

const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });

const { data: existing } = await supabase
  .from('profiles')
  .select('id')
  .eq('phone', phone)
  .maybeSingle();

if (existing) {
  console.log('Admin account already exists for phone:', phone);
  process.exit(0);
}

const { data: authUser, error: authErr } = await supabase.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  user_metadata: {
    name,
    phone,
    skip_profile_trigger: 'true',
  },
});

if (authErr || !authUser.user) {
  console.error('Failed to create admin auth user:', authErr?.message);
  process.exit(1);
}

const { error: profErr } = await supabase.from('profiles').insert({
  id: authUser.user.id,
  farm_id: null,
  name,
  phone,
  role: 'admin',
  active: true,
  must_change_password: false,
});

if (profErr) {
  console.error('Failed to insert admin profile:', profErr.message);
  process.exit(1);
}

console.log(`Seeded admin account: phone=${phone}, password=${password}`);
