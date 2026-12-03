import { EndpointError } from 'sdk';
import { requireActor } from '../lib/access.js';

export default async function (_input, ctx) {
  try {
    const telegramId = requireActor(ctx);
    return { ok: true, telegramId };
  } catch {
    throw new EndpointError('Unauthorized');
  }
}
