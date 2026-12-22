import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createDemoCookieValue, verifyDemoCookieValue } from '../demo/auth';
import { DEMO_RESIDENT_ACCOUNT } from '../demo/constants';

const VALID_SECRET = 'a'.repeat(32);

test('1. Missing DEMO_SESSION_SECRET throws on create and returns null on verify', () => {
  const prev = process.env.DEMO_SESSION_SECRET;
  delete process.env.DEMO_SESSION_SECRET;
  try {
    assert.throws(() =>
      createDemoCookieValue({
        id: DEMO_RESIDENT_ACCOUNT.id,
        email: DEMO_RESIDENT_ACCOUNT.email,
        name: DEMO_RESIDENT_ACCOUNT.name,
        role: 'resident',
        isDemoSession: true,
      })
    );
    assert.equal(verifyDemoCookieValue('abc.def'), null);
  } finally {
    if (prev !== undefined) process.env.DEMO_SESSION_SECRET = prev;
  }
});

test('2. Secret shorter than 32 characters is rejected', () => {
  const prev = process.env.DEMO_SESSION_SECRET;
  process.env.DEMO_SESSION_SECRET = 'short-secret';
  try {
    assert.throws(() =>
      createDemoCookieValue({
        id: DEMO_RESIDENT_ACCOUNT.id,
        email: DEMO_RESIDENT_ACCOUNT.email,
        name: DEMO_RESIDENT_ACCOUNT.name,
        role: 'resident',
        isDemoSession: true,
      })
    );
    assert.equal(verifyDemoCookieValue('abc.def'), null);
  } finally {
    if (prev !== undefined) process.env.DEMO_SESSION_SECRET = prev;
    else delete process.env.DEMO_SESSION_SECRET;
  }
});

test('3 & 4. Valid dedicated secret creates and verifies cookie', () => {
  const prev = process.env.DEMO_SESSION_SECRET;
  process.env.DEMO_SESSION_SECRET = VALID_SECRET;
  try {
    const cookie = createDemoCookieValue({
      id: DEMO_RESIDENT_ACCOUNT.id,
      email: DEMO_RESIDENT_ACCOUNT.email,
      name: DEMO_RESIDENT_ACCOUNT.name,
      role: 'resident',
      isDemoSession: true,
    });
    const verified = verifyDemoCookieValue(cookie);
    assert.ok(verified);
    assert.equal(verified.id, DEMO_RESIDENT_ACCOUNT.id);
    assert.equal(verified.role, 'resident');
  } finally {
    if (prev !== undefined) process.env.DEMO_SESSION_SECRET = prev;
    else delete process.env.DEMO_SESSION_SECRET;
  }
});

test('5. Tampered cookie returns null', () => {
  const prev = process.env.DEMO_SESSION_SECRET;
  process.env.DEMO_SESSION_SECRET = VALID_SECRET;
  try {
    const cookie = createDemoCookieValue({
      id: DEMO_RESIDENT_ACCOUNT.id,
      email: DEMO_RESIDENT_ACCOUNT.email,
      name: DEMO_RESIDENT_ACCOUNT.name,
      role: 'resident',
      isDemoSession: true,
    });
    const [payload] = cookie.split('.');
    assert.equal(verifyDemoCookieValue(`${payload}.tampered-sig`), null);
  } finally {
    if (prev !== undefined) process.env.DEMO_SESSION_SECRET = prev;
    else delete process.env.DEMO_SESSION_SECRET;
  }
});

test('6. Expired cookie with valid signature returns null', () => {
  const prev = process.env.DEMO_SESSION_SECRET;
  process.env.DEMO_SESSION_SECRET = VALID_SECRET;
  try {
    const expiredPayload = Buffer.from(
      JSON.stringify({ id: DEMO_RESIDENT_ACCOUNT.id, role: 'resident', exp: Math.floor(Date.now() / 1000) - 60 }),
      'utf8'
    ).toString('base64url');
    const sig = createHmac('sha256', VALID_SECRET).update(expiredPayload).digest('base64url');
    assert.equal(verifyDemoCookieValue(`${expiredPayload}.${sig}`), null);
  } finally {
    if (prev !== undefined) process.env.DEMO_SESSION_SECRET = prev;
    else delete process.env.DEMO_SESSION_SECRET;
  }
});

test('7. Removed Supabase fallback: SUPABASE_SERVICE_ROLE_KEY alone does not enable demo signing', () => {
  const prevDemo = process.env.DEMO_SESSION_SECRET;
  const prevSupabase = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.DEMO_SESSION_SECRET;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 's'.repeat(40);
  try {
    assert.throws(() =>
      createDemoCookieValue({
        id: DEMO_RESIDENT_ACCOUNT.id,
        email: DEMO_RESIDENT_ACCOUNT.email,
        name: DEMO_RESIDENT_ACCOUNT.name,
        role: 'resident',
        isDemoSession: true,
      })
    );
    assert.equal(verifyDemoCookieValue('abc.def'), null);
  } finally {
    if (prevDemo !== undefined) process.env.DEMO_SESSION_SECRET = prevDemo;
    else delete process.env.DEMO_SESSION_SECRET;
    if (prevSupabase !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = prevSupabase;
    else delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  }
});
