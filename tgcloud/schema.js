import { table, integer, text, unique, index, sql } from 'sdk/db';

export const users = table('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  telegramId: integer('telegram_id').notNull().unique(),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull().default(sql`(unixepoch())`),
});

// Small, isolated proof of persistent reads and writes before the product schema is expanded.
export const probes = table('probes', {
  telegramId: integer('telegram_id').primaryKey(),
  visits: integer('visits').notNull().default(0),
});

export const workspaces = table('workspaces', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  ownerId: integer('owner_id').notNull(),
  kind: text('kind').notNull(),
  personalKey: text('personal_key').unique(),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull().default(sql`(unixepoch())`),
}, t => ({ ownerIndex: index('idx_workspaces_owner').on(t.ownerId) }));

export const members = table('members', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  workspaceId: integer('workspace_id').notNull(),
  userId: integer('user_id').notNull(),
  role: text('role').notNull(),
  canRead: integer('can_read').notNull().default(1),
  canWrite: integer('can_write').notNull().default(1),
}, t => ({
  membership: unique('uq_members_workspace_user').on(t.workspaceId, t.userId),
  userIndex: index('idx_members_user').on(t.userId),
}));

export const stocks = table('stocks', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  workspaceId: integer('workspace_id').notNull(),
  category: text('category').notNull(),
  name: text('name').notNull(),
  quantity: integer('quantity').notNull().default(0),
  dailyUse: integer('daily_use').notNull().default(0),
  cycle: integer('cycle').notNull().default(1),
  version: integer('version').notNull().default(1),
  deletedAt: integer('deleted_at'),
}, t => ({ scopeIndex: index('idx_stocks_workspace').on(t.workspaceId, t.deletedAt) }));
