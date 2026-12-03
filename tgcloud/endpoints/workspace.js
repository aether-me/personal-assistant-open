import { db, EndpointError } from 'sdk';
import { and, eq } from 'sdk/db';
import { users, workspaces, members } from '../schema.js';
import { requireActor } from '../lib/access.js';

export default async function (_input, ctx) {
  let actor;
  try { actor = requireActor(ctx); } catch { throw new EndpointError('Unauthorized'); }
  const name = String(ctx.initData.user.first_name || 'Пользователь').slice(0, 100);
  await db.insert(users).values({ telegramId: actor, name })
    .onConflictDoUpdate({ target: users.telegramId, set: { name } }).run();
  const personalKey = `user:${actor}`;
  await db.insert(workspaces).values({ ownerId: actor, kind: 'personal', personalKey, name: 'Личное' })
    .onConflictDoUpdate({ target: workspaces.personalKey, set: { name: 'Личное' } }).run();
  const workspace = await db.select().from(workspaces).where(eq(workspaces.personalKey, personalKey)).get();
  if (!workspace) throw new Error('Personal workspace creation failed');
  await db.insert(members).values({ workspaceId: workspace.id, userId: actor, role: 'owner' })
    .onConflictDoUpdate({ target: [members.workspaceId, members.userId], set: { role: 'owner' } }).run();
  const membership = await db.select().from(members)
    .where(and(eq(members.workspaceId, workspace.id), eq(members.userId, actor))).get();
  if (membership?.role !== 'owner') throw new Error('Personal workspace membership is inconsistent');
  return { workspaceId: workspace.id, name: workspace.name };
}
