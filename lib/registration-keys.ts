import { createHash, timingSafeEqual } from 'crypto';

export type AccountType = 'staff' | 'admin';

interface KeyConfig {
  valid: boolean;
  reason?: string;
  staffKey?: string;
  adminKey?: string;
}

export function getKeys(): KeyConfig {
  const staffKey = process.env.AVRON_STAFF_REGISTRATION_KEY;
  const adminKey = process.env.AVRON_ADMIN_REGISTRATION_KEY;

  if (!staffKey || staffKey.length < 12) {
    return { valid: false, reason: 'Staff registration key is missing or too short.' };
  }
  if (!adminKey || adminKey.length < 12) {
    return { valid: false, reason: 'Admin registration key is missing or too short.' };
  }
  if (staffKey === adminKey) {
    return { valid: false, reason: 'Staff and admin registration keys must be different.' };
  }
  return { valid: true, staffKey, adminKey };
}

function safeEqual(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a).digest();
  const hashB = createHash('sha256').update(b).digest();
  if (hashA.length !== hashB.length) return false;
  return timingSafeEqual(hashA, hashB);
}

export function matchKey(provided: string, accountType: AccountType): boolean {
  const cfg = getKeys();
  if (!cfg.valid) return false;
  if (accountType === 'staff') return safeEqual(provided, cfg.staffKey!);
  return safeEqual(provided, cfg.adminKey!);
}

// Per-instance in-memory rate limiter. On serverless, each instance
// has its own counter; this is a best-effort throttle, not a hard
// distributed limit.
interface RateEntry { count: number; firstAttempt: number; }
const rateMap = new Map<string, RateEntry>();
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

export function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateMap.get(ip);
  if (!entry) {
    rateMap.set(ip, { count: 1, firstAttempt: now });
    return true;
  }
  if (now - entry.firstAttempt > WINDOW_MS) {
    rateMap.set(ip, { count: 1, firstAttempt: now });
    return true;
  }
  entry.count += 1;
  if (entry.count > MAX_ATTEMPTS) return false;
  return true;
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return 'unknown';
}
