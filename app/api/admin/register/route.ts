import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getKeys, matchKey, type AccountType } from '@/lib/registration-keys';

interface RegistrationBody {
  email?: string;
  password?: string;
  fullName?: string;
  registrationKey?: string;
  accountType?: AccountType;
  role?: 'staff' | 'admin';
  departmentId?: string | null;
  employeeId?: string;
  phone?: string;
  designation?: string;
}

export async function POST(request: Request) {
  let body: RegistrationBody;
  try {
    body = await request.json() as RegistrationBody;
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const email = body.email?.trim().toLowerCase() || '';
  const password = body.password || '';
  const fullName = body.fullName?.trim() || '';

  if (!email || !email.includes('@') || !fullName) {
    return NextResponse.json({ error: 'Name and a valid email are required.' }, { status: 400 });
  }
  if (password.length < 10) {
    return NextResponse.json({ error: 'Password must be at least 10 characters.' }, { status: 400 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ error: 'Server is missing SUPABASE_SERVICE_ROLE_KEY.' }, { status: 503 });
  }
  if (!anonKey) {
    return NextResponse.json({ error: 'Server is missing NEXT_PUBLIC_SUPABASE_ANON_KEY.' }, { status: 503 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Anon client for public reads (department validation) — survives service-role key issues
  const anon = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let role: 'staff' | 'admin' = 'staff';
  let viaRegistrationKey = false;

  // Path A: registration key (self-registration). Role derived ONLY from which key matched.
  if (body.registrationKey && body.accountType) {
    const cfg = getKeys();
    if (!cfg.valid) {
      return NextResponse.json({ error: 'Registration is not configured correctly.' }, { status: 503 });
    }
    if (matchKey(body.registrationKey, body.accountType)) {
      role = body.accountType;
      viaRegistrationKey = true;
    } else {
      return NextResponse.json({ error: 'Not authorized.' }, { status: 403 });
    }
  }

  // Path B: logged-in admin creating users (no registration key)
  if (!viaRegistrationKey) {
    const authorization = request.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Not authorized.' }, { status: 401 });
    }
    const sessionClient = createClient(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      global: { headers: { Authorization: authorization } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: { user } } = await sessionClient.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Not authorized.' }, { status: 401 });

    const { data: actor } = await admin.from('profiles').select('role,is_active').eq('id', user.id).maybeSingle();
    if (!actor || actor.role !== 'admin' || actor.is_active !== true) {
      return NextResponse.json({ error: 'Not authorized.' }, { status: 403 });
    }
    role = body.role === 'admin' ? 'admin' : 'staff';
  }

  const departmentId = body.departmentId?.trim() || null;
  const employeeId = body.employeeId?.trim() || null;

  const [departmentCheck, employeeCheck, emailCheck] = await Promise.all([
    departmentId
      ? anon.from('departments').select('id').eq('id', departmentId).eq('is_active', true).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    employeeId
      ? admin.from('profiles').select('id').eq('employee_id', employeeId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    admin.from('profiles').select('id').eq('email', email).maybeSingle(),
  ]);

  if (departmentId) {
    if (departmentCheck.error) {
      console.error('Department lookup failed:', JSON.stringify({ code: departmentCheck.error.code, message: departmentCheck.error.message }));
      return NextResponse.json({ error: 'Could not verify the selected department. Please try again.' }, { status: 500 });
    }
    if (!departmentCheck.data) return NextResponse.json({ error: 'The selected department does not exist or is no longer active.' }, { status: 400 });
  }
  if (employeeCheck.data) return NextResponse.json({ error: 'An account with that Employee ID already exists.' }, { status: 409 });
  if (emailCheck.data) return NextResponse.json({ error: 'An account with that email already exists.' }, { status: 409 });

  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) {
    console.error('Create user failed:', JSON.stringify({ status: error?.status, code: error?.code, message: error?.message }));
    const duplicate = error?.message.toLowerCase().includes('already');
    if (duplicate) return NextResponse.json({ error: 'An account with that email already exists.' }, { status: 409 });
    const credentialIssue = error?.status === 401 || error?.status === 403;
    return NextResponse.json({
      error: credentialIssue
        ? 'The server could not create accounts. The Supabase service key is missing or invalid.'
        : 'Unable to create the account.',
    }, { status: credentialIssue ? 503 : 400 });
  }

  const { error: profileError } = await admin.from('profiles').insert({
    id: data.user.id,
    email,
    full_name: fullName,
    role,
    department_id: departmentId,
    is_active: true,
    employee_id: employeeId,
    phone: body.phone?.trim() || null,
    designation: body.designation?.trim() || null,
  });

  if (profileError) {
    console.error('Profile insert failed:', profileError);
    await admin.auth.admin.deleteUser(data.user.id);
    return NextResponse.json({ error: 'Account creation could not be completed. Please try again.' }, { status: 500 });
  }

  const auditAction = role === 'admin' ? 'user_created' : 'user_created';
  const { error: auditError } = await admin.from('audit_logs').insert({
    table_name: 'profiles',
    record_id: data.user.id,
    action: auditAction,
    new_value: { email, full_name: fullName, role },
    reason: `Account created via ${viaRegistrationKey ? `${role} registration key` : 'admin invitation'}`,
  });
  if (auditError) console.error('Audit log insert failed:', auditError);

  return NextResponse.json({ success: true });
}
