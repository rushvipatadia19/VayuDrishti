import test from 'node:test';
import assert from 'node:assert/strict';
import { mapPatchIncidentRpcError } from '../db';

test('40001 with CASE_CLOSED maps to 409 BAD_TRANSITION', () => {
  const mapped = mapPatchIncidentRpcError({
    code: '40001',
    message: 'CASE_CLOSED: incident abc is already closed and locked',
  });
  assert.equal(mapped.status, 409);
  assert.equal(mapped.code, 'BAD_TRANSITION');
});

test('40001 with STATUS_CONFLICT or generic message maps to 409 CONFLICT', () => {
  const conflict = mapPatchIncidentRpcError({
    code: '40001',
    message: 'STATUS_CONFLICT: incident abc changed concurrently',
  });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.code, 'CONFLICT');

  const generic = mapPatchIncidentRpcError({ code: '40001' });
  assert.equal(generic.status, 409);
  assert.equal(generic.code, 'CONFLICT');
});

test('P0001 with VERSION_REQUIRED maps to 400 VALIDATION', () => {
  const mapped = mapPatchIncidentRpcError({
    code: 'P0001',
    message: 'VERSION_REQUIRED: expectedVersion is required',
  });
  assert.equal(mapped.status, 400);
  assert.equal(mapped.code, 'VALIDATION');
});
