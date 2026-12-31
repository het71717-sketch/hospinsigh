import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return NextResponse.json({ error: 'Account closure is not available right now.' }, { status: 503 });
  }

  let body: { password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const password = body.password || '';
  if (!password) return NextResponse.json({ error: 'Enter your password to continue.' }, { status: 400 });

  const authorization = request.headers.get('authorization');
  const token = authorization?.startsWith('Bearer ') ? authorization.slice('Bearer '.length) : null;
  if (!token) return NextResponse.json({ error: 'Your session has expired. Please sign in again.' }, { status: 401 });

  const sessionClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: { user }, error: userError } = await sessionClient.auth.getUser();
  if (userError || !user?.email) {
    return NextResponse.json({ error: 'Your session has expired. Please sign in again.' }, { status: 401 });
  }

  const verifyClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: verifyError } = await verifyClient.auth.signInWithPassword({ email: user.email, password });
  if (verifyError) {
    if (verifyError.status === 429) {
      return NextResponse.json({ error: 'Too many attempts. Please wait a few minutes and try again.' }, { status: 429 });
    }
    if (verifyError.status === 400 || verifyError.status === 401 || verifyError.status === 403) {
      return NextResponse.json({ error: 'Password is incorrect.' }, { status: 403 });
    }
    console.error('Password verification failed:', JSON.stringify({ status: verifyError.status, code: verifyError.code }));
    return NextResponse.json({ error: 'Could not verify your password. Please try again.' }, { status: 503 });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: profile, error: profileError } = await adminClient
    .from('profiles').select('role,is_active').eq('id', user.id).maybeSingle();
  if (profileError || !profile) {
    console.error('Profile lookup failed:', JSON.stringify({ code: profileError?.code, message: profileError?.message }));
    return NextResponse.json({ error: 'Could not load your account. Please try again.' }, { status: 500 });
  }

  if (profile.role === 'admin' && profile.is_active) {
    const { count, error: countError } = await adminClient
      .from('profiles').select('id', { count: 'exact', head: true })
      .eq('role', 'admin').eq('is_active', true).neq('id', user.id);
    if (countError) {
      console.error('Admin count failed:', JSON.stringify({ code: countError.code, message: countError.message }));
      return NextResponse.json({ error: 'Could not verify administrator access. Please try again.' }, { status: 500 });
    }
    if (!count) {
      return NextResponse.json({
        error: 'You are the only active administrator. Add or activate another administrator before closing this account.',
      }, { status: 409 });
    }
  }

  const closedEmail = `closed-${user.id}@removed.invalid`;
  const { error: banError } = await adminClient.auth.admin.updateUserById(user.id, {
    email: closedEmail,
    email_confirm: true,
    ban_duration: '876000h',
  });
  if (banError) {
    console.error('Account disable failed:', JSON.stringify({ status: banError.status, code: banError.code }));
    return NextResponse.json({ error: 'Could not close your account. Please try again.' }, { status: 500 });
  }

  const { error: scrubError } = await adminClient.from('profiles').update({
    full_name: 'Former staff member',
    email: closedEmail,
    phone: null,
    designation: null,
    is_active: false,
  }).eq('id', user.id);
  if (scrubError) {
    console.error('Profile scrub failed:', JSON.stringify({ code: scrubError.code, message: scrubError.message }));
    return NextResponse.json({ error: 'Could not finish closing your account. Please contact an administrator.' }, { status: 500 });
  }

  await adminClient.auth.admin.signOut(token, 'global');

  const { error: auditError } = await adminClient.from('audit_logs').insert({
    table_name: 'profiles',
    record_id: user.id,
    action: 'account_closed',
    changed_by: user.id,
    reason: 'User closed their own account; sign-in disabled and personal details removed',
  });
  if (auditError) console.error('Audit log insert failed:', auditError.message);

  return NextResponse.json({ success: true });
}
