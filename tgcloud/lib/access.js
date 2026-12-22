// Identity is accepted exclusively from the platform-verified endpoint context.
// Only canonical decimal integers are converted; never coerce arbitrary values.
function positiveInteger(value) {
  if (typeof value === 'string') {
    if (!/^[1-9][0-9]{0,15}$/.test(value)) return null;
    value = Number(value);
  }
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}
const typeOf = value => value === null ? 'null' : typeof value;
export function inspectAuth(ctx, nowSeconds = Math.floor(Date.now() / 1000)) {
  const data = ctx?.initData, user = data?.user;
  const rawId = user?.id, rawDate = data?.auth_date;
  const actor = positiveInteger(rawId), date = positiveInteger(rawDate);
  const age = date === null ? 'invalid' : date > nowSeconds + 60 ? 'future' :
    nowSeconds - date > 86400 ? 'expired' : 'fresh';
  const decision = !data ? 'missing_context' : !user ? 'missing_user' :
    actor === null ? 'invalid_id' : age !== 'fresh' ? 'auth_' + age : 'accepted';
  const legacy = !Number.isSafeInteger(rawId) || rawId <= 0 ? 'rejected_id' :
    !Number.isSafeInteger(rawDate) || rawDate > nowSeconds + 60 || nowSeconds - rawDate > 86400 ?
      'rejected_auth_date' : 'accepted';
  return { actor, safe: { initDataType: typeOf(data), userType: typeOf(user),
    idType: typeOf(rawId), authDateType: typeOf(rawDate), age, legacy, decision } };
}
export function requireActor(ctx, nowSeconds = Math.floor(Date.now() / 1000)) {
  const { actor, safe } = inspectAuth(ctx, nowSeconds);
  if (safe.decision !== 'accepted') throw new Error('Authenticated Telegram user required');
  return actor;
}

export function canAccess({ actorId, membership, workspaceId, action }) {
  if (!Number.isSafeInteger(actorId) || !Number.isSafeInteger(workspaceId)) return false;
  if (!membership || membership.userId !== actorId || membership.workspaceId !== workspaceId) return false;
  if (membership.role === 'owner' || membership.role === 'admin') return true;
  if (membership.role !== 'member') return false;
  return action === 'read' ? membership.canRead === true || membership.canRead === 1 :
    action === 'write' ? membership.canWrite === true || membership.canWrite === 1 : false;
}
