// Supabase Edge Function: manage-users
// Handles privileged user operations with service-role auth admin API:
// - Owner: create_worker, set_worker_active
// - Admin: list_users, set_user_active, reset_user_password

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function errorJson(status: number, code: string, message: string) {
  return json(status, { error: { code, message } });
}

function normalizePhone(raw: string): string {
  const trimmed = raw.trim().replace(/[\s\-()]/g, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('0') && trimmed.length === 11) {
    return `+234${trimmed.slice(1)}`;
  }
  if (!trimmed.startsWith('+') && /^\d{10,15}$/.test(trimmed)) {
    return `+${trimmed}`;
  }
  return trimmed;
}

function phoneToSyntheticEmail(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return `phone_${digits}@agrohub.local`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return errorJson(405, 'METHOD_NOT_ALLOWED', 'Use POST');
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return errorJson(500, 'SERVER_CONFIG_ERROR', 'Missing Supabase environment variables');
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return errorJson(401, 'UNAUTHORIZED', 'Missing Authorization header');
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const { data: authData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !authData.user) {
    return errorJson(401, 'UNAUTHORIZED', 'Invalid or expired session');
  }

  const { data: caller, error: callerErr } = await adminClient
    .from('profiles')
    .select('id, farm_id, role, active')
    .eq('id', authData.user.id)
    .single();

  if (callerErr || !caller || !caller.active) {
    return errorJson(403, 'FORBIDDEN', 'Account is inactive or missing profile');
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return errorJson(400, 'BAD_REQUEST', 'Invalid JSON body');
  }

  const action = String(payload.action || '');

  // -------------------------------------------------------------------------
  // OWNER ACTION: create_worker
  // -------------------------------------------------------------------------
  if (action === 'create_worker') {
    if (caller.role !== 'owner' || !caller.farm_id) {
      return errorJson(403, 'FORBIDDEN', 'Only farm owners with a farm can add workers');
    }

    const name = String(payload.name || '').trim();
    const phone = normalizePhone(String(payload.phone || ''));
    const password = String(payload.password || '');

    if (!name || phone.replace(/\D/g, '').length < 7 || password.length < 6) {
      return errorJson(400, 'VALIDATION_ERROR', 'Name, valid phone number, and password (6+ chars) are required');
    }

    const { data: existingPhone } = await adminClient
      .from('profiles')
      .select('id')
      .eq('phone', phone)
      .maybeSingle();

    if (existingPhone) {
      return errorJson(409, 'PHONE_EXISTS', 'A user with this phone number already exists');
    }

    const email = phoneToSyntheticEmail(phone);
    const { data: createdAuth, error: createErr } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        name,
        phone,
        skip_profile_trigger: 'true',
      },
    });

    if (createErr || !createdAuth.user) {
      const msg = createErr?.message || 'Failed to create worker account';
      const status = msg.toLowerCase().includes('already') ? 409 : 400;
      return errorJson(status, 'CREATE_USER_FAILED', msg);
    }

    const { data: profile, error: profErr } = await adminClient
      .from('profiles')
      .insert({
        id: createdAuth.user.id,
        farm_id: caller.farm_id,
        name,
        phone,
        role: 'worker',
        active: true,
        must_change_password: true,
      })
      .select('*')
      .single();

    if (profErr) {
      await adminClient.auth.admin.deleteUser(createdAuth.user.id);
      return errorJson(400, 'PROFILE_INSERT_FAILED', profErr.message);
    }

    return json(201, { worker: profile });
  }

  // -------------------------------------------------------------------------
  // OWNER ACTION: set_worker_active
  // -------------------------------------------------------------------------
  if (action === 'set_worker_active') {
    if (caller.role !== 'owner' || !caller.farm_id) {
      return errorJson(403, 'FORBIDDEN', 'Only farm owners can manage workers');
    }

    const workerId = String(payload.workerId || '');
    const active = Boolean(payload.active);

    const { data: target } = await adminClient
      .from('profiles')
      .select('id, farm_id, role')
      .eq('id', workerId)
      .maybeSingle();

    if (!target || target.farm_id !== caller.farm_id || target.role !== 'worker') {
      return errorJson(404, 'NOT_FOUND', 'Worker not found on your farm');
    }

    const { error: banErr } = await adminClient.auth.admin.updateUserById(workerId, {
      ban_duration: active ? 'none' : '876000h',
    });
    if (banErr) {
      return errorJson(400, 'AUTH_UPDATE_FAILED', banErr.message);
    }

    const { data: updated, error: updErr } = await adminClient
      .from('profiles')
      .update({ active })
      .eq('id', workerId)
      .select('*')
      .single();

    if (updErr) {
      return errorJson(400, 'PROFILE_UPDATE_FAILED', updErr.message);
    }

    return json(200, { worker: updated });
  }

  // -------------------------------------------------------------------------
  // ADMIN ACTION: list_users
  // -------------------------------------------------------------------------
  if (action === 'list_users') {
    if (caller.role !== 'admin') {
      return errorJson(403, 'FORBIDDEN', 'Admin role required');
    }

    // Strip characters that are special in LIKE patterns or PostgREST filter syntax.
    const query = String(payload.query || '')
      .replace(/[%_,()*\\"]/g, ' ')
      .trim()
      .slice(0, 100);

    let listQuery = adminClient
      .from('profiles')
      .select('id, farm_id, name, phone, role, active, must_change_password, created_at, updated_at, farms:farm_id(name)')
      .order('created_at', { ascending: false });

    // Filter in the database BEFORE limiting, so search covers every account,
    // not just the 200 newest.
    if (query) {
      const conditions = [
        `name.ilike."%${query}%"`,
        `phone.ilike."%${query}%"`,
        `role.ilike."%${query}%"`,
      ];
      // Let admins search "0801..." against numbers stored as "+234801...".
      const digits = query.replace(/\D/g, '');
      if (digits.length >= 4) {
        const withoutTrunkZero = digits.startsWith('0') ? digits.slice(1) : digits;
        conditions.push(`phone.ilike."%${withoutTrunkZero}%"`);
      }
      listQuery = listQuery.or(conditions.join(','));
    }

    const { data: rows, error: listErr } = await listQuery.limit(200);

    if (listErr) {
      return errorJson(400, 'LIST_FAILED', listErr.message);
    }

    return json(200, { users: rows || [] });
  }

  // -------------------------------------------------------------------------
  // ADMIN ACTION: set_user_active
  // -------------------------------------------------------------------------
  if (action === 'set_user_active') {
    if (caller.role !== 'admin') {
      return errorJson(403, 'FORBIDDEN', 'Admin role required');
    }

    const userId = String(payload.userId || '');
    const active = Boolean(payload.active);

    if (!userId || userId === caller.id) {
      return errorJson(400, 'VALIDATION_ERROR', 'Cannot disable your own admin account');
    }

    const { error: banErr } = await adminClient.auth.admin.updateUserById(userId, {
      ban_duration: active ? 'none' : '876000h',
    });
    if (banErr) {
      return errorJson(400, 'AUTH_UPDATE_FAILED', banErr.message);
    }

    const { data: updated, error: updErr } = await adminClient
      .from('profiles')
      .update({ active })
      .eq('id', userId)
      .select('id, farm_id, name, phone, role, active, must_change_password, created_at, updated_at')
      .single();

    if (updErr) {
      return errorJson(400, 'UPDATE_FAILED', updErr.message);
    }

    return json(200, { user: updated });
  }

  // -------------------------------------------------------------------------
  // ADMIN ACTION: reset_user_password
  // -------------------------------------------------------------------------
  if (action === 'reset_user_password') {
    if (caller.role !== 'admin') {
      return errorJson(403, 'FORBIDDEN', 'Admin role required');
    }

    const userId = String(payload.userId || '');
    const tempPassword = String(payload.tempPassword || '');

    if (!userId || tempPassword.length < 6) {
      return errorJson(400, 'VALIDATION_ERROR', 'Temporary password must be at least 6 characters');
    }

    const { error: authUpdErr } = await adminClient.auth.admin.updateUserById(userId, {
      password: tempPassword,
    });
    if (authUpdErr) {
      return errorJson(400, 'AUTH_UPDATE_FAILED', authUpdErr.message);
    }

    const { data: updated, error: updErr } = await adminClient
      .from('profiles')
      .update({ must_change_password: true })
      .eq('id', userId)
      .select('id, farm_id, name, phone, role, active, must_change_password, created_at, updated_at')
      .single();

    if (updErr) {
      return errorJson(400, 'UPDATE_FAILED', updErr.message);
    }

    return json(200, { user: updated });
  }

  return errorJson(400, 'UNKNOWN_ACTION', `Unsupported action: ${action}`);
});
