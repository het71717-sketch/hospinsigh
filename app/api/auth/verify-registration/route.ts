import { NextResponse } from 'next/server';
import { getKeys, matchKey, checkRateLimit, getClientIp, type AccountType } from '@/lib/registration-keys';

export async function POST(request: Request) {
  const cfg = getKeys();
  if (!cfg.valid) {
    console.error('Registration not configured:', cfg.reason);
    return NextResponse.json({ error: 'Registration is not configured correctly.' }, { status: 503 });
  }

  const ip = getClientIp(request);
  if (!checkRateLimit(ip)) {
    return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429 });
  }

  let body: { accountType?: AccountType; authorizationPassword?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }

  const accountType = body.accountType;
  const provided = body.authorizationPassword || '';

  if (accountType !== 'staff' && accountType !== 'admin') {
    return NextResponse.json({ error: 'Invalid account type.' }, { status: 400 });
  }
  if (!provided) {
    return NextResponse.json({ error: 'Authorization passkey is required.' }, { status: 400 });
  }

  if (!matchKey(provided, accountType)) {
    return NextResponse.json({ error: 'Incorrect authorization passkey.' }, { status: 403 });
  }

  return NextResponse.json({ authorized: true, accountType });
}
