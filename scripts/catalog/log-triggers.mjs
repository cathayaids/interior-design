// AD-072: the revision-log triggers of the furniture catalogue, generated from the live table definitions.
//
// SQLite cannot turn a whole row into JSON, so every log trigger lists its table's columns. When a migration adds a
// column to a logged table, it must drop and recreate that table's three log triggers with this generator:
//
//   node scripts/catalog/log-triggers.mjs --db <catalogue built up to that migration> [table …]
//
// test/server/catalog-admin.test.mjs checks that the triggers in a fresh catalogue match what this generator makes
// from it, so a forgotten column fails the tests.
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

/** Content tables whose every change is logged in catalog_change. */
export const LOGGED_TABLES = Object.freeze([
  'licence', 'category', 'asset', 'asset_file', 'asset_surface', 'asset_tag', 'item', 'item_room', 'item_style',
  'item_tag', 'variant', 'finish', 'finish_surface', 'item_finish', 'catalog_setting', 'style', 'look', 'alias',
  'supplier', 'offer', 'curated_set', 'curated_set_item',
]);
/** Link tables: removing a row (a tag, a room, a finish choice) is an edit, not a deletion of catalogue data. */
export const DELETABLE_TABLES = Object.freeze(['item_room', 'item_style', 'item_tag', 'item_finish', 'asset_surface', 'asset_tag', 'finish_surface']);

const q = (name) => `"${name.replaceAll('"', '""')}"`;

export function tableColumns(db, table) {
  const cols = db.prepare(`SELECT name, pk FROM pragma_table_info(?) ORDER BY cid`).all(table);
  if (!cols.length) throw new Error(`no table ${table}`);
  return { columns: cols.map((c) => c.name), key: cols.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name) };
}

/** The CREATE TRIGGER statements that log inserts, updates and (link tables only) deletes of one table. */
export function logTriggerSql(db, table) {
  const { columns, key } = tableColumns(db, table);
  const row = (ref) => `json_object(${columns.map((c) => `'${c}', ${ref}.${q(c)}`).join(', ')})`;
  const rowKey = (ref) => key.map((c) => `${ref}.${q(c)}`).join(` || '#' || `);
  const revision = '(SELECT revision FROM catalog_writer WHERE id = 1)';
  const insert = (op, ref, before, after) =>
    `INSERT INTO catalog_change (revision, tbl, row_key, op, before_json, after_json) VALUES (${revision}, '${table}', ${rowKey(ref)}, '${op}', ${before}, ${after});`;
  const out = [
    `CREATE TRIGGER ${table}_log_insert AFTER INSERT ON ${q(table)}\nBEGIN ${insert('insert', 'NEW', 'NULL', row('NEW'))} END;`,
    `CREATE TRIGGER ${table}_log_update AFTER UPDATE ON ${q(table)}\nBEGIN ${insert('update', 'OLD', row('OLD'), row('NEW'))} END;`,
  ];
  if (DELETABLE_TABLES.includes(table)) {
    out.push(`CREATE TRIGGER ${table}_log_delete AFTER DELETE ON ${q(table)}\nBEGIN ${insert('delete', 'OLD', row('OLD'), 'NULL')} END;`);
  }
  return out;
}

/** A trigger that refuses to change a row's key: an id, once there, never changes (module-conventions.md §6). */
export function keyFrozenSql(db, table) {
  const { key } = tableColumns(db, table);
  const changed = key.map((c) => `OLD.${q(c)} IS NOT NEW.${q(c)}`).join(' OR ');
  return `CREATE TRIGGER ${table}_key_frozen BEFORE UPDATE OF ${key.map(q).join(', ')} ON ${q(table)} WHEN ${changed}\n` +
    `BEGIN SELECT RAISE(ABORT, '${table}: ids never change; add a new row instead'); END;`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--db');
  if (i < 0 || !args[i + 1]) { console.error('usage: node scripts/catalog/log-triggers.mjs --db <catalog.sqlite> [table …]'); process.exit(2); }
  const tables = args.filter((a, n) => n !== i && n !== i + 1);
  const db = new DatabaseSync(args[i + 1], { readOnly: true });
  for (const t of tables.length ? tables : LOGGED_TABLES) console.log(logTriggerSql(db, t).join('\n'));
  db.close();
}
