import { db, EndpointError } from 'sdk';
import { sql } from 'sdk/db';
import { probes } from '../schema.js';
import { requireActor } from '../lib/access.js';

export default async function (_input, ctx) {
  let telegramId;
  try {
    telegramId = requireActor(ctx);
  } catch {
    throw new EndpointError('Unauthorized');
  }
  const [row] = await db.insert(probes).values({ telegramId, visits: 1 })
    .onConflictDoUpdate({ target: probes.telegramId, set: { visits: sql`${probes.visits} + 1` } })
    .returning().run();
  return { visits: row.visits };
}
