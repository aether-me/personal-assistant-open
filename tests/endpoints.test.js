import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SourceTextModule, SyntheticModule } from 'node:vm';

const tables = Object.fromEntries(['users', 'workspaces', 'members', 'stocks', 'probes'].map(name =>
  [name, Object.fromEntries(['id', 'telegramId', 'personalKey', 'workspaceId', 'userId', 'role', 'version', 'deletedAt'].map(key => [key, key]))]));
const data = Object.fromEntries(Object.keys(tables).map(name => [name, []]));
for (const [name, value] of Object.entries(tables)) value.tableName = name;

const eq = (key, value) => row => row[key] === value;
const and = (...conditions) => row => conditions.every(condition => condition(row));
const isNull = key => row => row[key] == null;
const sql = parts => ({ operation: parts[0].startsWith('CASE WHEN') ? 'replenish' : 'increment' });
class EndpointError extends Error {}

const db = {
  select() {
    let table, predicate = () => true;
    const query = {
      from(value) { table = value; return query; },
      where(value) { predicate = value; return query; },
      async get() { return data[table.tableName].find(predicate) ?? null; },
      async all() { return data[table.tableName].filter(predicate).map(row => ({ ...row })); },
    };
    return query;
  },
  insert(table) {
    let value, conflict, returning = false;
    const query = {
      values(input) { value = input; return query; },
      onConflictDoUpdate(options) { conflict = options; return query; },
      returning() { returning = true; return query; },
      async run() {
        const rows = data[table.tableName];
        let row = conflict && rows.find(candidate =>
          [conflict.target].flat().every(key => candidate[key] === value[key]));
        if (row) Object.assign(row, conflict.set);
        else {
          row = { ...value, id: rows.length + 1, version: 1, cycle: 1, deletedAt: null };
          rows.push(row);
        }
        return returning ? [{ ...row }] : { rowsAffected: 1 };
      },
    };
    return query;
  },
  update(table) {
    let change, predicate = () => true;
    const query = {
      set(value) { change = value; return query; },
      where(value) { predicate = value; return query; },
      returning() { return query; },
      async run() {
        const row = data[table.tableName].find(predicate);
        if (!row) return [];
        const previousQuantity = row.quantity;
        for (const [key, value] of Object.entries(change)) row[key] = value?.operation === 'increment' ? row[key] + 1 :
          value?.operation === 'replenish' ? row[key] + (change.quantity > previousQuantity ? 1 : 0) : value;
        return [{ ...row }];
      },
    };
    return query;
  },
};

const sdk = new SyntheticModule(['db', 'EndpointError'], function () {
  this.setExport('db', db); this.setExport('EndpointError', EndpointError);
}, { identifier: 'sdk' });
const sdkDb = new SyntheticModule(['eq', 'and', 'isNull', 'sql'], function () {
  this.setExport('eq', eq); this.setExport('and', and); this.setExport('isNull', isNull); this.setExport('sql', sql);
}, { identifier: 'sdk/db' });
const schema = new SyntheticModule(Object.keys(tables), function () {
  for (const [key, value] of Object.entries(tables)) this.setExport(key, value);
}, { identifier: 'schema' });
const modules = new Map();
async function load(path) {
  const identifier = new URL(path, import.meta.url).href;
  let module = modules.get(identifier);
  if (!module) {
    module = new SourceTextModule(await readFile(new URL(identifier), 'utf8'), { identifier });
    modules.set(identifier, module);
  }
  await module.link(async (specifier, parent) => {
    if (specifier === 'sdk') return sdk;
    if (specifier === 'sdk/db') return sdkDb;
    if (specifier.endsWith('schema.js')) return schema;
    const child = new URL(specifier, parent.identifier).href;
    if (!modules.has(child)) modules.set(child,
      new SourceTextModule(await readFile(new URL(child), 'utf8'), { identifier: child }));
    return modules.get(child);
  });
  await module.evaluate();
  return module.namespace.default;
}

test('endpoint CRUD enforces workspace isolation and optimistic versions', async () => {
  const workspace = await load('../tgcloud/endpoints/workspace.js');
  const inventory = await load('../tgcloud/endpoints/inventory.js');
  const ctx = id => ({ initData: { user: { id, first_name: 'Test' }, auth_date: Math.floor(Date.now() / 1000) } });
  const a = await workspace({}, ctx(101));
  const b = await workspace({}, ctx(202));
  assert.notEqual(a.workspaceId, b.workspaceId);
  const created = await inventory({ action: 'create', workspaceId: a.workspaceId,
    stock: { name: 'Корм', category: 'Корм', quantity: 50, dailyUse: 10 } }, ctx(101));
  assert.equal(created.stock.daysLeft, 5);
  await assert.rejects(inventory({ action: 'list', workspaceId: a.workspaceId }, ctx(202)), EndpointError);
  await assert.rejects(inventory({ action: 'update', workspaceId: a.workspaceId, id: created.stock.id,
    version: 1, stock: { name: 'Чужой', category: 'Корм', quantity: 0, dailyUse: 10 } }, ctx(202)), EndpointError);
  assert.deepEqual((await inventory({ action: 'list', workspaceId: b.workspaceId }, ctx(202))).stocks, []);
  const updated = await inventory({ action: 'update', workspaceId: a.workspaceId, id: created.stock.id,
    version: created.stock.version, stock: { name: 'Корм', category: 'Корм', quantity: 100, dailyUse: 10 } }, ctx(101));
  assert.equal(updated.stock.version, 2);
  assert.equal(updated.stock.cycle, 2);
  await assert.rejects(inventory({ action: 'delete', workspaceId: a.workspaceId, id: created.stock.id, version: 1 }, ctx(101)), EndpointError);
  await inventory({ action: 'delete', workspaceId: a.workspaceId, id: created.stock.id, version: 2 }, ctx(101));
  assert.deepEqual((await inventory({ action: 'list', workspaceId: a.workspaceId }, ctx(101))).stocks, []);
  await assert.rejects(inventory({ action: 'list', workspaceId: b.workspaceId }, { initData: {} }), EndpointError);
});
