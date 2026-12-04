import { db, EndpointError } from 'sdk';
import { and, eq, isNull, sql } from 'sdk/db';
import { members, stocks } from '../schema.js';
import { canAccess, requireActor } from '../lib/access.js';
import { forecastDays, validateStockInput } from '../lib/inventory.js';

export default async function (input, ctx) {
  let actor;
  try { actor = requireActor(ctx); } catch { throw new EndpointError('Unauthorized'); }
  const workspaceId = input?.workspaceId;
  if (!Number.isSafeInteger(workspaceId) || workspaceId <= 0) throw new EndpointError('Invalid workspace');
  const action = input?.action;
  if (!['list', 'create', 'update', 'delete'].includes(action)) throw new EndpointError('Invalid action');
  const membership = await db.select().from(members)
    .where(and(eq(members.workspaceId, workspaceId), eq(members.userId, actor))).get();
  if (!canAccess({ actorId: actor, membership, workspaceId, action: action === 'list' ? 'read' : 'write' })) {
    throw new EndpointError('Access denied');
  }
  if (action === 'list') {
    const rows = await db.select().from(stocks)
      .where(and(eq(stocks.workspaceId, workspaceId), isNull(stocks.deletedAt))).all();
    return { stocks: rows.map(row => ({ ...row, daysLeft: forecastDays(row) })) };
  }
  if (action === 'create') {
    let data;
    try { data = validateStockInput(input.stock); } catch { throw new EndpointError('Invalid stock'); }
    const [row] = await db.insert(stocks).values({ ...data, workspaceId }).returning().run();
    return { stock: { ...row, daysLeft: forecastDays(row) } };
  }
  const id = input?.id;
  const version = input?.version;
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(version) || version <= 0) {
    throw new EndpointError('Invalid stock reference');
  }
  const scope = and(eq(stocks.id, id), eq(stocks.workspaceId, workspaceId),
    eq(stocks.version, version), isNull(stocks.deletedAt));
  let change;
  if (action === 'delete') {
    change = { deletedAt: Math.floor(Date.now() / 1000), version: sql`${stocks.version} + 1` };
  } else {
    let data;
    try { data = validateStockInput(input.stock); } catch { throw new EndpointError('Invalid stock'); }
    change = { ...data, cycle: sql`CASE WHEN ${data.quantity} > ${stocks.quantity} THEN ${stocks.cycle} + 1 ELSE ${stocks.cycle} END`,
      version: sql`${stocks.version} + 1` };
  }
  const [row] = await db.update(stocks).set(change).where(scope).returning().run();
  if (!row) throw new EndpointError('Stock changed or unavailable');
  return { stock: { ...row, daysLeft: forecastDays(row) } };
}
