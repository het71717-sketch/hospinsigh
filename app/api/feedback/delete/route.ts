import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  let body: { responseId?: string; token?: string; bulk?: boolean; responseIds?: string[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });

  const sessionClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: { user } } = await sessionClient.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });

  const adminClient = serviceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
    : null;

  if (!adminClient) return NextResponse.json({ error: 'Server is missing SUPABASE_SERVICE_ROLE_KEY.' }, { status: 503 });

  const { data: profile } = await adminClient.from('profiles').select('role,is_active,full_name').eq('id', user.id).maybeSingle();
  if (!profile || profile.role !== 'admin' || !profile.is_active) {
    return NextResponse.json({ error: 'Not authorized. Only admins can delete feedback.' }, { status: 403 });
  }

  // Verify deletion token
  if (!body.token) return NextResponse.json({ error: 'Deletion authorization token is required.' }, { status: 400 });

  const { data: token } = await adminClient.from('deletion_tokens')
    .select('*').eq('token', body.token).maybeSingle();

  if (!token) return NextResponse.json({ error: 'Invalid deletion token.' }, { status: 403 });
  if (token.is_used) return NextResponse.json({ error: 'This deletion token has already been used.' }, { status: 403 });
  if (new Date(token.expires_at) < new Date()) return NextResponse.json({ error: 'Deletion token has expired.' }, { status: 403 });
  if (token.admin_id !== user.id) return NextResponse.json({ error: 'Token does not belong to current admin.' }, { status: 403 });

  // Determine which IDs to delete
  let idsToDelete: string[] = [];
  if (body.bulk && token.is_bulk) {
    idsToDelete = token.response_ids_bulk || [];
  } else if (!body.bulk && !token.is_bulk) {
    if (token.response_id !== body.responseId) {
      return NextResponse.json({ error: 'Token does not match this feedback record.' }, { status: 403 });
    }
    idsToDelete = [token.response_id];
  } else {
    return NextResponse.json({ error: 'Token type mismatch.' }, { status: 403 });
  }

  if (idsToDelete.length === 0) return NextResponse.json({ error: 'No records to delete.' }, { status: 400 });

  // Delete only after verifying everything; check row count
  const { data: deletedRows, error: deleteError } = await adminClient.from('feedback_responses')
    .delete().in('id', idsToDelete).select('id');

  if (deleteError) {
    return NextResponse.json({ error: 'Failed to delete feedback: ' + deleteError.message }, { status: 500 });
  }
  if (!deletedRows || deletedRows.length !== idsToDelete.length) {
    return NextResponse.json({ error: 'Some records could not be deleted.' }, { status: 500 });
  }

  // Mark token as used only after successful delete
  await adminClient.from('deletion_tokens').update({ is_used: true }).eq('id', token.id);

  // Log audit after successful delete
  const { error: auditError } = await adminClient.from('audit_logs').insert({
    table_name: 'feedback_responses',
    record_id: idsToDelete.join(',').slice(0, 200),
    action: 'delete',
    changed_by: user.id,
    changed_by_name: profile.full_name || 'Admin',
    reason: `Admin deleted ${idsToDelete.length} feedback record(s) after PDF export`,
    metadata: { ids: idsToDelete, token_id: token.id },
  });
  if (auditError) console.error('Audit log insert failed:', auditError);

  return NextResponse.json({ success: true, deletedCount: idsToDelete.length });
}

// GET endpoint to create a deletion token (after PDF export)
export async function PUT(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

  let body: { responseId?: string; bulk?: boolean; responseIds?: string[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });

  const sessionClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: { user } } = await sessionClient.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });

  const { data: profile } = await sessionClient.from('profiles').select('role,is_active').eq('id', user.id).maybeSingle();
  if (!profile || profile.role !== 'admin' || !profile.is_active) {
    return NextResponse.json({ error: 'Not authorized.' }, { status: 403 });
  }

  const isBulk = body.bulk === true;
  const ids = isBulk ? (body.responseIds || []) : [body.responseId];

  if (!body.responseId && !isBulk) return NextResponse.json({ error: 'Feedback ID is required.' }, { status: 400 });
  if (isBulk && ids.length === 0) return NextResponse.json({ error: 'No records selected.' }, { status: 400 });

  // Create deletion token
  const { data: token, error } = await sessionClient.from('deletion_tokens').insert({
    response_id: ids[0],
    admin_id: user.id,
    is_bulk: isBulk,
    response_ids_bulk: isBulk ? ids : [],
  }).select('token,expires_at').single();

  if (error || !token) {
    return NextResponse.json({ error: 'Failed to create deletion authorization.' }, { status: 500 });
  }

  return NextResponse.json({ token: token.token, expiresAt: token.expires_at });
}
