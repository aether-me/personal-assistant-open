import { table, integer, text, unique, index, uniqueIndex, sql } from 'sdk/db';
const now = sql`(unixepoch())`;
export const users = table('users', {
 id: integer('id').primaryKey({autoIncrement:true}), telegramId: integer('telegram_id').notNull().unique(),
 name: text('name').notNull(), createdAt: integer('created_at').notNull().default(now),
 username: text('username'), firstName: text('first_name'), lastName: text('last_name'), status: text('status').notNull().default('active')
});
export const userSettings=table('user_settings',{userId:integer('user_id').primaryKey(),timezone:text('timezone').notNull().default('UTC'),activeWorkspace:integer('active_workspace'),enabledModules:text('enabled_modules').notNull().default('["inventory","notes","reminders"]'),onboardedAt:integer('onboarded_at').default(-1)});
export const categories=table('categories',{
 id:integer('id').primaryKey({autoIncrement:true}),workspaceId:integer('workspace_id').notNull(),kind:text('kind').notNull(),name:text('name').notNull(),normalizedName:text('normalized_name').notNull(),createdBy:integer('created_by').notNull(),createdAt:integer('created_at').notNull().default(now),archivedAt:integer('archived_at')
},t=>({nameKey:unique('uq_categories_name').on(t.workspaceId,t.kind,t.normalizedName),scope:index('idx_categories_scope').on(t.workspaceId,t.kind,t.archivedAt)}));
export const probes=table('probes',{telegramId:integer('telegram_id').primaryKey(),visits:integer('visits').notNull().default(0)});
export const workspaces=table('workspaces',{
 id:integer('id').primaryKey({autoIncrement:true}),ownerId:integer('owner_id').notNull(),kind:text('kind').notNull(),
 personalKey:text('personal_key').unique(),name:text('name').notNull(),createdAt:integer('created_at').notNull().default(now),deletedAt:integer('deleted_at')
},t=>({ownerIndex:index('idx_workspaces_owner').on(t.ownerId)}));
export const members=table('members',{
 id:integer('id').primaryKey({autoIncrement:true}),workspaceId:integer('workspace_id').notNull(),userId:integer('user_id').notNull(),
 role:text('role').notNull(),canRead:integer('can_read').notNull().default(1),canWrite:integer('can_write').notNull().default(1),revokedAt:integer('revoked_at'),inviteToken:text('invite_token').unique()
},t=>({membership:unique('uq_members_workspace_user').on(t.workspaceId,t.userId),userIndex:index('idx_members_user').on(t.userId)}));
export const invitations=table('workspace_invitations',{
 id:integer('id').primaryKey({autoIncrement:true}),token:text('token').notNull().unique(),workspaceId:integer('workspace_id').notNull(),createdBy:integer('created_by').notNull(),expiresAt:integer('expires_at').notNull(),revokedAt:integer('revoked_at')
},t=>({scope:index('idx_invites_workspace').on(t.workspaceId)}));
export const stocks=table('stocks',{
 id:integer('id').primaryKey({autoIncrement:true}),workspaceId:integer('workspace_id').notNull(),category:text('category').notNull(),categoryId:integer('category_id'),name:text('name').notNull(),
 quantity:integer('quantity').notNull().default(0),dailyUse:integer('daily_use').notNull().default(0),cycle:integer('cycle').notNull().default(1),version:integer('version').notNull().default(1),deletedAt:integer('deleted_at'),
 unit:text('unit').notNull().default('pcs'),minimum:integer('minimum').notNull().default(0),comment:text('comment').notNull().default(''),createdAt:integer('created_at').notNull().default(0),creationKey:text('creation_key').unique(),createdBy:integer('created_by')
},t=>({scopeIndex:index('idx_stocks_workspace').on(t.workspaceId,t.deletedAt),categoryIndex:index('idx_stocks_category').on(t.workspaceId,t.categoryId)}));
export const inventoryTransactions=table('inventory_transactions',{
 id:integer('id').primaryKey({autoIncrement:true}),workspaceId:integer('workspace_id').notNull(),stockId:integer('stock_id').notNull(),actorId:integer('actor_id').notNull(),delta:integer('delta').notNull(),requested:integer('requested').notNull(),kind:text('kind').notNull(),comment:text('comment').notNull().default(''),operationKey:text('operation_key').notNull().unique(),createdAt:integer('created_at').notNull().default(now)
},t=>({scope:index('idx_transactions_scope').on(t.workspaceId,t.stockId)}));
export const notes=table('notes',{
 id:integer('id').primaryKey({autoIncrement:true}),workspaceId:integer('workspace_id').notNull(),authorId:integer('author_id').notNull(),visibility:text('visibility').notNull(),title:text('title').notNull(),body:text('body').notNull(),categoryId:integer('category_id'),creationKey:text('creation_key'),version:integer('version').notNull().default(1),createdAt:integer('created_at').notNull().default(now),updatedAt:integer('updated_at').notNull().default(now),deletedAt:integer('deleted_at')
},t=>({scope:index('idx_notes_scope').on(t.workspaceId,t.deletedAt),categoryIndex:index('idx_notes_category').on(t.workspaceId,t.categoryId),creationKey:uniqueIndex('uq_notes_creation').on(t.creationKey)}));
export const reminders=table('reminders',{
 id:integer('id').primaryKey({autoIncrement:true}),workspaceId:integer('workspace_id').notNull(),authorId:integer('author_id').notNull(),visibility:text('visibility').notNull(),title:text('title').notNull(),dueAt:integer('due_at').notNull(),status:text('status').notNull().default('pending'),creationKey:text('creation_key'),version:integer('version').notNull().default(1),createdAt:integer('created_at').notNull().default(now),deletedAt:integer('deleted_at')
},t=>({scope:index('idx_reminders_scope').on(t.workspaceId,t.deletedAt),due:index('idx_reminders_due').on(t.status,t.dueAt),creationKey:uniqueIndex('uq_reminders_creation').on(t.creationKey)}));
export const notificationDeliveries=table('notification_deliveries',{
 id:integer('id').primaryKey({autoIncrement:true}),reminderId:integer('reminder_id').notNull(),recipientId:integer('recipient_id').notNull(),version:integer('version').notNull(),status:text('status').notNull(),createdAt:integer('created_at').notNull().default(now),messageId:integer('message_id')
},t=>({dedupe:unique('uq_delivery').on(t.reminderId,t.recipientId,t.version)}));
