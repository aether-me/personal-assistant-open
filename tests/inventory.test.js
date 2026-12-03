import test from 'node:test';
import assert from 'node:assert/strict';
import { forecastDays, applyMovement, nextThreshold, validateStockInput } from '../tgcloud/lib/inventory.js';
import { canAccess, requireActor } from '../tgcloud/lib/access.js';

test('forecast handles empty stock and unknown consumption', () => {
  assert.equal(forecastDays({ quantity: 0, dailyUse: 25 }), 0);
  assert.equal(forecastDays({ quantity: 101, dailyUse: 25 }), 5);
  assert.equal(forecastDays({ quantity: 10, dailyUse: 0 }), null);
  assert.throws(() => forecastDays({ quantity: -1, dailyUse: 2 }), RangeError);
});

test('movement is immutable and replenishment starts a new cycle', () => {
  const before = { quantity: 100, dailyUse: 10, cycle: 3, version: 5 };
  assert.deepEqual(applyMovement(before, 20), { ...before, quantity: 120, cycle: 4, version: 6 });
  assert.equal(before.quantity, 100);
  assert.equal(applyMovement(before, -10).cycle, 3);
  assert.throws(() => applyMovement(before, -101), RangeError);
});

test('threshold crossing chooses the most urgent and skips delivered events', () => {
  assert.equal(nextThreshold({ previousDays: 10, currentDays: 2 }), 3);
  assert.equal(nextThreshold({ previousDays: 10, currentDays: 2, delivered: [3] }), null);
  assert.equal(nextThreshold({ previousDays: 2, currentDays: 2 }), null);
  assert.equal(nextThreshold({ previousDays: null, currentDays: 2 }), null);
});

test('actor identity and workspace membership are server-scoped', () => {
  assert.equal(requireActor({ initData: { user: { id: 101 }, auth_date: 1000 } }, 1100), 101);
  assert.throws(() => requireActor({ initData: {} }));
  assert.throws(() => requireActor({ initData: { user: { id: 101 }, auth_date: 1000 } }, 90000));
  const member = { userId: 101, workspaceId: 1, role: 'member', canRead: true, canWrite: false };
  assert.equal(canAccess({ actorId: 101, membership: member, workspaceId: 1, action: 'read' }), true);
  assert.equal(canAccess({ actorId: 101, membership: member, workspaceId: 1, action: 'write' }), false);
  assert.equal(canAccess({ actorId: 202, membership: member, workspaceId: 1, action: 'read' }), false);
  assert.equal(canAccess({ actorId: 101, membership: member, workspaceId: 2, action: 'read' }), false);
});

test('stock inputs are normalized and invalid quantities rejected', () => {
  assert.deepEqual(validateStockInput({ name: '  Корм  ', category: 'Корм', quantity: 120, dailyUse: 10 }),
    { name: 'Корм', category: 'Корм', quantity: 120, dailyUse: 10 });
  assert.throws(() => validateStockInput({ name: ' ', category: 'Корм', quantity: 1, dailyUse: 1 }), RangeError);
  assert.throws(() => validateStockInput({ name: 'Корм', category: 'Корм', quantity: 1.5, dailyUse: 1 }), RangeError);
  assert.throws(() => validateStockInput({ name: 'Корм', category: 'Корм', quantity: 1, dailyUse: -1 }), RangeError);
});

test('roles cannot escalate through a client-supplied workspace id', () => {
  const member = { userId: 101, workspaceId: 7, role: 'member', canRead: 1, canWrite: 0 };
  assert.equal(canAccess({ actorId: 101, membership: member, workspaceId: 7, action: 'read' }), true);
  assert.equal(canAccess({ actorId: 101, membership: member, workspaceId: 7, action: 'write' }), false);
  assert.equal(canAccess({ actorId: 202, membership: member, workspaceId: 7, action: 'read' }), false);
  assert.equal(canAccess({ actorId: 101, membership: member, workspaceId: 8, action: 'read' }), false);
  assert.equal(canAccess({ actorId: 101, membership: { ...member, role: 'unknown' }, workspaceId: 7, action: 'read' }), false);
  assert.equal(canAccess({ actorId: 101, membership: { ...member, role: 'owner' }, workspaceId: 7, action: 'write' }), true);
});
