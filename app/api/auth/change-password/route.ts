import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return NextResponse.json({ error: 'Password changes are not available right now.' }, { status: 503 });
  }

  let body: { currentPassword?: string; newPassword?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const currentPassword = body.currentPassword || '';
  const newPassword = body.newPassword || '';

  if (!currentPassword) return NextResponse.json({ error: 'Current password is required.' }, { status: 400 });
  if (!newPassword) return NextResponse.json({ error: 'New password is required.' }, { status: 400 });
  if (newPassword.length < 10) return NextResponse.json({ error: 'New password must be at least 10 characters.' }, { status: 400 });
  if (newPassword === currentPassword) return NextResponse.json({ error: 'New password must be different from the current password.' }, { status: 400 });

  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return NextResponse.json({ error: 'Your session has expired. Please sign in again.' }, { status: 401 });

  const sessionClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: { user }, error: userError } = await sessionClient.auth.getUser();
  if (userError || !user?.email) {
    return NextResponse.json({ error: 'Your session has expired. Please sign in again.' }, { status: 401 });
  }

  const verifyClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: verifyError } = await verifyClient.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  });
  if (verifyError) {
    if (verifyError.status === 429) {
      return NextResponse.json({ error: 'Too many attempts. Please wait a few minutes and try again.' }, { status: 429 });
    }
    if (verifyError.status === 400 || verifyError.status === 401 || verifyError.status === 403) {
      return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 403 });
    }
    console.error('Password verification failed:', JSON.stringify({ status: verifyError.status, code: verifyError.code }));
    return NextResponse.json({ error: 'Could not verify your current password. Please try again.' }, { status: 503 });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: updateError } = await adminClient.auth.admin.updateUserById(user.id, { password: newPassword });
  if (updateError) {
    console.error('Password update failed:', JSON.stringify({ status: updateError.status, code: updateError.code }));
    return NextResponse.json({ error: 'Failed to update password. Please try again.' }, { status: 500 });
  }

  const { error: auditError } = await adminClient.from('audit_logs').insert({
    table_name: 'profiles',
    record_id: user.id,
    action: 'password_change',
    changed_by: user.id,
    reason: 'User changed their password',
  });
  if (auditError) console.error('Audit log insert failed:', auditError.message);

  return NextResponse.json({ success: true });
}
