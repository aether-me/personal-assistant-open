export function requireActor(ctx, nowSeconds = Math.floor(Date.now() / 1000)) {
  const id = ctx?.initData?.user?.id;
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Authenticated Telegram user required');
  const authDate = ctx.initData.auth_date;
  if (!Number.isSafeInteger(authDate) || authDate > nowSeconds + 60 || nowSeconds - authDate > 86400) {
    throw new Error('Expired Telegram authentication');
  }
  return id;
}

export function canAccess({ actorId, membership, workspaceId, action }) {
  if (!Number.isSafeInteger(actorId) || !Number.isSafeInteger(workspaceId)) return false;
  if (!membership || membership.userId !== actorId || membership.workspaceId !== workspaceId) return false;
  if (membership.role === 'owner' || membership.role === 'admin') return true;
  if (membership.role !== 'member') return false;
  return action === 'read' ? membership.canRead === true || membership.canRead === 1 :
    action === 'write' ? membership.canWrite === true || membership.canWrite === 1 : false;
}
