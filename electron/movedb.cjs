// Rename a database and move tables between databases. MariaDB/MySQL have no RENAME DATABASE: the new database is
// created with the old one's character set, the base tables move with one atomic RENAME TABLE (data untouched,
// triggers follow their table), views/routines/events are re-created from the dump of the old database with the
// qualifier rewritten (RENAME TABLE cannot move views), and the old database is dropped only when nothing failed.
const fs = require('fs');
const os = require('os');
const path = require('path');
const server = require('./server.cjs');
const backup = require('./backup.cjs');
const copydb = require('./copydb.cjs');
const { t } = require('./i18n.cjs');

const qi = (s) => '`' + String(s).replace(/`/g, '``') + '`';
const validName = (db) => /^[^/\\.]{1,64}$/.test(db) && !/\s$/.test(db);

async function baseTables(connId, db) {
  const rows = await server.meta(connId, "SELECT TABLE_NAME AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME", [db]);
  return rows.map((r) => String(r.n));
}

/** Triggers of the given tables (all of the database's when `tables` is null) with their DDL: RENAME TABLE refuses to move a table that has one. */
async function triggersOf(connId, db, tables) {
  const only = tables && new Set(tables.map((x) => x.toLowerCase()));
  return server.withDedicated(connId, {}, async (c) => {
    const rows = Array.from(await c.query({ sql: 'SELECT TRIGGER_NAME, EVENT_OBJECT_TABLE FROM information_schema.TRIGGERS WHERE EVENT_OBJECT_SCHEMA = ?', rowsAsArray: true }, [db]));
    const names = rows.filter((r) => !only || only.has(String(r[1]).toLowerCase())).map((r) => String(r[0]));
    const out = [];
    for (const name of names) {
      const [row] = await c.query({ sql: `SHOW CREATE TRIGGER ${qi(db)}.${qi(name)}`, rowsAsArray: true });
      if (row[2] === null || row[2] === undefined) throw new Error(t('Il trigger {0} non è leggibile (privilegi insufficienti): le tabelle non sono state toccate.', name));
      out.push({ name, sqlMode: String(row[1] ?? ''), ddl: String(row[2]) });
    }
    return out;
  });
}

const dropTriggers = (connId, db, list) => (list.length ? server.runStatements(connId, list.map((x) => `DROP TRIGGER IF EXISTS ${qi(db)}.${qi(x.name)}`)) : null);

const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Trigger text for another database: the name and its ON table always follow; with `all`, every qualifier of `from` does. */
function retarget(ddl, from, to, all) {
  const q = `(?:\`${esc(from.replace(/`/g, '``'))}\`${/^\w+$/.test(from) ? `|(?<![\\w\`$])${esc(from)}` : ''})`;
  const rewrite = (re) => ddl.replace(re, (_, head) => `${head}${qi(to)}.`);
  if (all) return ddl.replace(new RegExp(`${q}\\.`, 'g'), `${qi(to)}.`);
  return rewrite(new RegExp(`(\\bTRIGGER\\s+)${q}\\.`, 'i')).replace(new RegExp(`(\\bON\\s+)${q}\\.`, 'i'), (_, head) => `${head}${qi(to)}.`);
}

/** Creates the triggers in `db`, written for it (they came from `from`; `all` = the whole database was renamed). */
async function createTriggers(connId, db, list, from, all) {
  if (!list.length) return;
  await server.withDedicated(connId, {}, async (c) => {
    await c.query(`USE ${qi(db)}`);
    for (const x of list) {
      await c.query({ sql: 'SET SESSION sql_mode = ?' }, [x.sqlMode]);
      await c.query(from ? retarget(x.ddl, from, db, all) : x.ddl);
    }
  });
}

const renameStatement = (src, tgt, tables) => `RENAME TABLE ${tables.map((x) => `${qi(src)}.${qi(x)} TO ${qi(tgt)}.${qi(x)}`).join(', ')}`;

/** Moves tables to another database of the same server in one atomic statement. Errors are thrown. */
async function moveTables(connId, src, tables, tgt) {
  if (src === tgt) throw new Error(t('Origine e destinazione coincidono.'));
  if (!tables.length) throw new Error(t('Nessuna tabella da spostare.'));
  const info = await copydb.targetInfo(connId, tgt);
  if (!info.exists) throw new Error(t('Database {0} non trovato.', tgt));
  const there = new Set((await baseTables(connId, tgt)).map((x) => x.toLowerCase()));
  const clash = tables.filter((x) => there.has(x.toLowerCase()));
  if (clash.length) throw new Error(t('Nel database {0} esistono già: {1}.', tgt, clash.join(', ')));
  const triggers = await triggersOf(connId, src, tables);
  await dropTriggers(connId, src, triggers);
  try { await server.runStatements(connId, [renameStatement(src, tgt, tables)]); } catch (err) {
    await createTriggers(connId, src, triggers).catch(() => {}); // RENAME TABLE is atomic: the tables are still where they were
    throw err;
  }
  try { await createTriggers(connId, tgt, triggers, src, false); } catch (err) {
    throw new Error(t('Tabelle spostate, ma i trigger non sono stati ricreati in {0}: {1}', tgt, err.message));
  }
  return { moved: tables.length };
}

/**
 * Renames a database. Returns { tables, code, skipped, dropped }: `skipped` = views/routines/events that could not
 * be re-created (the old database is then kept, holding them). On a failure before any table moved, the new
 * (empty) database is dropped again.
 */
async function renameDb(connId, src, tgt, onProgress = () => {}) {
  if (src === tgt) throw new Error(t('Origine e destinazione coincidono.'));
  if (!validName(tgt)) throw new Error(t('Nome di database non valido: {0}', tgt));
  if ((await copydb.targetInfo(connId, tgt)).exists) throw new Error(t('Il database {0} esiste già sulla destinazione.', tgt));
  const [cs] = await server.meta(connId, 'SELECT DEFAULT_CHARACTER_SET_NAME AS cs, DEFAULT_COLLATION_NAME AS co FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [src]);
  if (!cs) throw new Error(t('Database {0} non trovato.', src));
  const tables = await baseTables(connId, src);

  onProgress({ phase: 'create', db: src, tgt });
  try { await server.runStatements(connId, [`CREATE DATABASE ${qi(tgt)} CHARACTER SET ${cs.cs} COLLATE ${cs.co}`]); } catch {
    await server.runStatements(connId, [`CREATE DATABASE ${qi(tgt)} CHARACTER SET ${cs.cs}`]);
  }
  let triggers = [];
  if (tables.length) {
    onProgress({ phase: 'tables', db: src, tgt, total: tables.length });
    try {
      triggers = await triggersOf(connId, src, null);
      await dropTriggers(connId, src, triggers);
      await server.runStatements(connId, [renameStatement(src, tgt, tables)]);
    } catch (err) {
      // nothing moved (RENAME TABLE is atomic): put the triggers back and remove the empty new database
      await createTriggers(connId, src, triggers).catch(() => {});
      await server.runStatements(connId, [`DROP DATABASE ${qi(tgt)}`]).catch(() => {});
      throw err;
    }
  }

  // views, routines and events stay behind: dump them from the old database, written for the new one
  const file = path.join(os.tmpdir(), `mibsql-rename-${process.pid}-${Date.now()}.sql.gz`);
  const skipped = [];
  let code = 0;
  try {
    onProgress({ phase: 'code', db: src, tgt });
    await backup.dump(connId, src, file, { structure: true, data: false, routines: true, stripDefiner: false, part: 'code', renameDbs: { [src]: tgt } });
    // the file runs again in every round: views on views need an order, so stop when the failures stop shrinking
    let last = Infinity;
    for (let round = 0; round < 6; round++) {
      const res = await backup.restore(connId, tgt, file, { continueOnError: true });
      if (!round) code = res.statements;
      skipped.length = 0;
      for (const e of res.errors) skipped.push({ sql: String(e.sql).slice(0, 200), message: e.message });
      if (!skipped.length || skipped.length >= last) break;
      last = skipped.length;
    }
    try { await createTriggers(connId, tgt, triggers, src, true); } catch (err) { skipped.push({ sql: t('trigger'), message: err.message }); }
  } finally { fs.rmSync(file, { force: true }); }

  let dropped = false;
  if (!skipped.length) {
    onProgress({ phase: 'drop', db: src, tgt });
    await server.runStatements(connId, [`DROP DATABASE ${qi(src)}`]);
    dropped = true;
  }
  return { tables: tables.length, code, skipped, dropped };
}

module.exports = { moveTables, renameDb, baseTables };
