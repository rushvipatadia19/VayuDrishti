import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  authenticateDemoCredentials,
  createDemoCookieValue,
  getDemoUserByRole,
  getDemoUserFromRequest,
} from '@/lib/demo/auth';
import { DEMO_COOKIE_NAME } from '@/lib/demo/constants';
import { ok, fail } from '@/lib/response';

const DemoLoginSchema = z.union([
  z.object({
    role: z.enum(['resident', 'officer']),
  }),
  z.object({
    email: z.string().email(),
    password: z.string().min(1),
  }),
]);

export async function GET(req: NextRequest) {
  const user = getDemoUserFromRequest(req);
  if (!user) return fail('No active demo session.', 401, 'UNAUTHORIZED');
  return ok(user);
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail('Invalid JSON body.', 400, 'VALIDATION');
  }

  const parsed = DemoLoginSchema.safeParse(body);
  if (!parsed.success) {
    return fail('Select a valid demo role or enter demo credentials.', 400, 'VALIDATION');
  }

  const demoUser =
    'role' in parsed.data
      ? getDemoUserByRole(parsed.data.role)
      : authenticateDemoCredentials(parsed.data.email, parsed.data.password);

  if (!demoUser) {
    return fail('Invalid demo credentials.', 401, 'INVALID_CREDENTIALS');
  }

  let cookieVal: string;
  try {
    cookieVal = createDemoCookieValue(demoUser);
  } catch {
    return fail('Demo mode is not configured on this server.', 503, 'DEMO_UNCONFIGURED');
  }
  const res = NextResponse.json({ success: true, data: demoUser }, { status: 200 });
  res.cookies.set(DEMO_COOKIE_NAME, cookieVal, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ success: true, data: { signedOut: true } });
  res.cookies.set(DEMO_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return res;
}
