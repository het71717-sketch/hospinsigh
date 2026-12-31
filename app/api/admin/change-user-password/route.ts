import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return NextResponse.json({ error: 'Password changes are unavailable right now.' }, { status: 503 });
  }

  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'Your session has expired. Please sign in again.' }, { status: 401 });
  }

  let body: { userId?: string; newPassword?: string };
  try {
    body = await request.json() as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  if (!body.userId || !body.newPassword || body.newPassword.length < 10) {
    return NextResponse.json({ error: 'A new password of at least 10 characters is required.' }, { status: 400 });
  }

  const sessionClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: { user } } = await sessionClient.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Your session has expired. Please sign in again.' }, { status: 401 });

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: adminProfile } = await adminClient.from('profiles').select('role,is_active').eq('id', user.id).maybeSingle();
  if (!adminProfile || adminProfile.role !== 'admin' || !adminProfile.is_active) {
    return NextResponse.json({ error: 'Not authorized.' }, { status: 403 });
  }
  if (body.userId === user.id) {
    return NextResponse.json({ error: 'Use your personal password settings to change your own password.' }, { status: 400 });
  }

  const { error } = await adminClient.auth.admin.updateUserById(body.userId, { password: body.newPassword });
  if (error) {
    console.error('Admin password update failed:', JSON.stringify({ status: error.status, code: error.code }));
    return NextResponse.json({ error: 'Could not update that user password.' }, { status: 500 });
  }

  const { error: auditError } = await adminClient.from('audit_logs').insert({
    table_name: 'profiles',
    record_id: body.userId,
    action: 'admin_password_change',
    changed_by: user.id,
    reason: 'Administrator changed a user password',
  });
  if (auditError) console.error('Admin password audit insert failed:', auditError.message);

  return NextResponse.json({ success: true });
}
