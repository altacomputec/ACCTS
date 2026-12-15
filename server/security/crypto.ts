import crypto from 'crypto';

// Runtime fallback secret if SESSION_SECRET is not provided in environment
const RUNTIME_SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function generateApiKey(): { rawKey: string; prefix: string; hash: string } {
  const randomPart = crypto.randomBytes(24).toString('base64url');
  const rawKey = `sk_strat_${randomPart}`;
  const prefix = rawKey.slice(0, 16) + '...';
  const hash = hashApiKey(rawKey);
  return { rawKey, prefix, hash };
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function generateSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const signature = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(rawToken)
    .digest('base64url');
  const fullToken = `${rawToken}.${signature}`;
  const tokenHash = crypto.createHash('sha256').update(fullToken).digest('hex');
  return { rawToken: fullToken, tokenHash };
}

export function verifyAndHashSessionToken(fullToken: string): string | null {
  const dotIdx = fullToken.indexOf('.');
  if (dotIdx <= 0) return null;
  const rawToken = fullToken.slice(0, dotIdx);
  const providedSig = fullToken.slice(dotIdx + 1);
  if (!rawToken || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(rawToken)
    .digest('base64url');

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  return crypto.createHash('sha256').update(fullToken).digest('hex');
}

export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}
