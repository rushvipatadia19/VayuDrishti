import { createHmac, timingSafeEqual } from 'crypto';
import type { NextRequest } from 'next/server';
import {
  DEMO_ACCOUNTS,
  DEMO_COOKIE_NAME,
  DEMO_OFFICER_ACCOUNT,
  DEMO_RESIDENT_ACCOUNT,
} from './constants';

export interface DemoSessionUser {
  id: string;
  email: string;
  name: string;
  role: 'resident' | 'officer';
  isDemoSession: true;
}

function getSigningSecret(): string {
  const secret = process.env.DEMO_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      'DEMO_SESSION_SECRET must be set to a random string of at least 32 characters to enable demo login.'
    );
  }
  return secret;
}

function sign(payloadB64: string): string {
  return createHmac('sha256', getSigningSecret()).update(payloadB64).digest('base64url');
}

export function authenticateDemoCredentials(
  email: string,
  password: string
): DemoSessionUser | null {
  const norm = email.trim().toLowerCase();
  const match = DEMO_ACCOUNTS.find(
    (a) => a.email.toLowerCase() === norm && a.password === password
  );
  if (!match) return null;
  return {
    id: match.id,
    email: match.email,
    name: match.name,
    role: match.role,
    isDemoSession: true,
  };
}

export function createDemoCookieValue(user: DemoSessionUser): string {
  const payload = {
    id: user.id,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12, // 12h TTL
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = sign(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifyDemoCookieValue(raw: string | undefined): DemoSessionUser | null {
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  let expectedSig: string;
  try {
    expectedSig = sign(payloadB64);
  } catch {
    return null;
  }
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      id?: string;
      role?: string;
      exp?: number;
    };
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (parsed.id === DEMO_RESIDENT_ACCOUNT.id && parsed.role === 'resident') {
      return {
        id: DEMO_RESIDENT_ACCOUNT.id,
        email: DEMO_RESIDENT_ACCOUNT.email,
        name: DEMO_RESIDENT_ACCOUNT.name,
        role: 'resident',
        isDemoSession: true,
      };
    }
    if (parsed.id === DEMO_OFFICER_ACCOUNT.id && parsed.role === 'officer') {
      return {
        id: DEMO_OFFICER_ACCOUNT.id,
        email: DEMO_OFFICER_ACCOUNT.email,
        name: DEMO_OFFICER_ACCOUNT.name,
        role: 'officer',
        isDemoSession: true,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function getDemoUserFromRequest(req: NextRequest): DemoSessionUser | null {
  const cookieVal = req.cookies.get(DEMO_COOKIE_NAME)?.value;
  return verifyDemoCookieValue(cookieVal);
}
