import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  let body: { password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const password = body.password || '';
  if (!password) return NextResponse.json({ error: 'Password is required.' }, { status: 400 });

  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });

  const sessionClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: { user }, error: userError } = await sessionClient.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });

  // Verify password by attempting sign-in
  const verifyClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: verifyError } = await verifyClient.auth.signInWithPassword({
    email: user.email!,
    password,
  });

  if (verifyError) return NextResponse.json({ error: 'Password is incorrect.' }, { status: 403 });

  // Log the logout audit event
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceRoleKey) {
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error: auditError } = await adminClient.from('audit_logs').insert({
      table_name: 'auth',
      record_id: user.id,
      action: 'logout',
      changed_by: user.id,
      reason: 'Password-verified logout',
    });
    if (auditError) console.error('Audit log insert failed:', auditError);
  }

  return NextResponse.json({ success: true });
}
