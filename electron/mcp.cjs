// MCP server over stdio (`mib-sql --mcp`): Electron runs without a window, so safeStorage can still read the
// saved passwords from the system keyring. Read-only, and only for connections the user ticked
// "Allow AI assistants (MCP)" on. stdout carries the protocol and nothing else: logs go to stderr.
const readline = require('readline');
const { app } = require('electron');
const connections = require('./connections.cjs');
const server = require('./server.cjs');
const explorer = require('./explorer.cjs');
const library = require('./library.cjs');
const { createServer } = require('./mcpcore.cjs');

const QUERY_SECONDS = 30;

const exposed = () => connections.list().filter((c) => c.mcp === true && !c.engine);

/** Connection by name or id, only if exposed. */
function resolve(ref) {
  const list = exposed();
  const key = String(ref ?? '').trim();
  const found = list.find((c) => c.id === key) ?? list.find((c) => c.name.toLowerCase() === key.toLowerCase());
  if (!found) throw new Error(`Connection "${key}" is not available. Use list_connections; the user enables a connection in MiB-SQL (connection dialog, "Allow AI assistants (MCP)").`);
  return found.id;
}

// One open per connection even when calls overlap (the pool and the SSH tunnel are created once).
const opening = new Map();
function ensureOpen(connId) {
  if (!opening.has(connId)) {
    opening.set(connId, server.open(connId).catch((err) => {
      opening.delete(connId);
      if (/denied|ER_ACCESS/i.test(`${err.code} ${err.message}`)) throw new Error(`${err.message} Password missing: open the connection in MiB-SQL once and tick "Save password in the system keyring".`);
      throw err;
    }));
  }
  return opening.get(connId);
}

const guarded = (fn) => async (connId, ...rest) => { await ensureOpen(connId); return fn(connId, ...rest); };

const backend = {
  resolve,
  connections: () => exposed().map((c) => ({ name: c.name, id: c.id, host: c.socket || `${c.host}:${c.port}`, user: c.user, database: c.database || null })),
  test: async (connId) => { await ensureOpen(connId); return server.info(connId); },
  databases: guarded((connId) => explorer.databases(connId)),
  objects: guarded((connId, db) => explorer.objects(connId, db)),
  table: guarded(async (connId, db, table) => {
    const [columns, indexes, foreignKeys, createStatement] = await Promise.all([
      explorer.columns(connId, db, table), explorer.indexes(connId, db, table), explorer.foreignKeys(connId, db, table),
      explorer.ddl(connId, db, 'table', table),
    ]);
    if (!columns.length) throw new Error(`Table or view \`${db}\`.\`${table}\` not found.`);
    return { columns, indexes, foreignKeys, createStatement };
  }),
  // A dedicated connection per call, inside a READ ONLY transaction: whatever slips past the guard cannot write.
  query: guarded(async (connId, db, sql, { maxRows }) => {
    try {
      return await server.withDedicated(connId, db ? { database: db } : {}, async (c) => {
        await c.query(`SET SESSION max_statement_time = ${QUERY_SECONDS}`).catch(() => {}); // MariaDB
        await c.query(`SET SESSION max_execution_time = ${QUERY_SECONDS * 1000}`).catch(() => {}); // MySQL
        // the guard reads the text with backslash escapes and plain double quotes: make the server read it the same way
        await c.query("SET SESSION sql_mode = REPLACE(REPLACE(@@sql_mode, 'NO_BACKSLASH_ESCAPES', ''), 'ANSI_QUOTES', '')");
        await c.query('START TRANSACTION READ ONLY');
        const t0 = performance.now();
        // server limits cover SELECT only on MySQL: the watchdog kills whatever still runs after the limit
        const watchdog = setTimeout(() => server.kill(connId, c.threadId, true).catch(() => {}), (QUERY_SECONDS + 2) * 1000);
        try {
          const stream = c.queryStream({ sql });
          let columns = [];
          stream.on('fields', (m) => { columns = m.map((x) => x.name()); });
          const rows = [];
          let total = 0;
          let cut = false;
          try {
            for await (const r of stream) {
              total++;
              if (rows.length < maxRows) rows.push(r.map((v) => server.cell(v, 256)));
            }
          } catch (err) {
            if (!rows.length) throw err;
            cut = true; // time limit hit while counting: the rows read so far are still good
          }
          return { columns, rows, total: cut ? null : total, truncated: cut || total > rows.length, ms: Math.round(performance.now() - t0) };
        } finally { clearTimeout(watchdog); await c.query('ROLLBACK').catch(() => {}); }
      });
    } catch (err) { throw new Error(err.sqlMessage || err.message); }
  }),
  history: ({ search, connection, status, limit }) => {
    // only exposed connections, also when none is named
    const ids = new Set(exposed().map((c) => c.id));
    const r = library.listHistory({ q: search, connId: connection, status: status ?? 'all', limit: 100000 });
    const mine = r.entries.filter((e) => ids.has(e.connId));
    return { total: mine.length, entries: mine.slice(0, limit).map((e) => ({ at: e.at, connection: e.conn, database: e.db, sql: e.sql, ms: e.ms, rows: e.rows, error: e.error })) };
  },
  snippets: () => library.snippets().list.map((s) => ({ prefix: s.prefix, name: s.name, body: s.body })),
};

function start() {
  // nothing but protocol messages on stdout
  for (const k of ['log', 'info', 'debug']) console[k] = (...a) => console.error(...a);
  const handle = createServer(backend, { name: 'mib-sql', version: app.getVersion() });
  const send = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let pending = 0;
  let closed = false;
  const maybeQuit = () => { if (closed && pending === 0) process.stdout.write('', () => app.quit()); };
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    pending++;
    try {
      const out = Array.isArray(msg) ? (await Promise.all(msg.map(handle))).filter(Boolean) : await handle(msg);
      if (out && (!Array.isArray(out) || out.length)) send(out);
    } catch (err) { console.error(err); } finally { pending--; maybeQuit(); }
  });
  // stdin closed: finish the calls still running (their answers are owed), then quit
  rl.on('close', () => { closed = true; maybeQuit(); });
}

module.exports = { start, backend };
