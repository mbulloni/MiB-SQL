const test = require('node:test');
const assert = require('node:assert/strict');
const { guard, createServer } = require('../electron/mcpcore.cjs');

test('guard accepts one read statement', () => {
  assert.equal(guard('SELECT 1;'), 'SELECT 1');
  assert.equal(guard('  with a as (select 1) select * from a '), 'with a as (select 1) select * from a');
  assert.equal(guard('SHOW TABLES'), 'SHOW TABLES');
  assert.equal(guard("select 'a; delete from t' as x"), "select 'a; delete from t' as x");
  assert.equal(guard('(select 1) union (select 2)'), '(select 1) union (select 2)');
  assert.equal(guard("select 'x' -- INTO OUTFILE\n"), "select 'x' -- INTO OUTFILE");
});

test('guard refuses writes, several statements and file access', () => {
  for (const sql of ['', '  ', 'DELETE FROM t', 'update t set a=1', 'DROP TABLE t', 'CALL p()', 'USE db', 'SET @a=1', 'INSERT INTO t VALUES (1)',
    'select 1; select 2', 'select 1; drop table t', "select '\\' into outfile '/tmp/x' -- '", 'explain analyze delete from t', 'explain delete from t',
    "select * from t into outfile '/tmp/x'", "SELECT 1 INTO DUMPFILE '/tmp/x'", 'select * from t for update', 'select * from t lock in share mode',
    "select load_file('/etc/passwd')", 'select /*!50000 1 */', 'select /*M! 1 */ 1', 'with x as (select 1) delete from t'])
    assert.throws(() => guard(sql), Error, sql);
});

const fake = {
  resolve: (r) => { if (r !== 'prod') throw new Error('no such connection'); return 'id1'; },
  connections: () => [{ name: 'prod', id: 'id1' }],
  query: async (id, db, sql, o) => ({ columns: ['a'], rows: [['x'.repeat(5000)], [2]], total: 2, truncated: false, sql, db, o }),
};
const rpc = (srv, method, params, id = 1) => srv({ jsonrpc: '2.0', id, method, params });

test('protocol: initialize, tools/list, notifications, unknown method', async () => {
  const srv = createServer(fake, { version: '9' });
  const init = await rpc(srv, 'initialize', { protocolVersion: '2025-03-26' });
  assert.equal(init.result.protocolVersion, '2025-03-26');
  assert.deepEqual(init.result.serverInfo, { name: 'mib-sql', version: '9' });
  assert.equal(await srv({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const list = await rpc(srv, 'tools/list');
  assert.ok(list.result.tools.some((t) => t.name === 'run_query'));
  assert.equal((await rpc(srv, 'nope')).error.code, -32601);
  assert.equal((await rpc(srv, 'tools/call', { name: 'nope' })).error.code, -32602);
});

test('run_query: guard first, cells clipped, errors come back as tool errors', async () => {
  const srv = createServer(fake);
  const ok = await rpc(srv, 'tools/call', { name: 'run_query', arguments: { connection: 'prod', sql: 'select 1', max_rows: 99999 } });
  const body = JSON.parse(ok.result.content[0].text);
  assert.equal(body.o.maxRows, 5000);
  assert.match(body.rows[0][0], /… \(5000 chars\)$/);
  const bad = await rpc(srv, 'tools/call', { name: 'run_query', arguments: { connection: 'prod', sql: 'delete from t' } });
  assert.equal(bad.result.isError, true);
  const nope = await rpc(srv, 'tools/call', { name: 'run_query', arguments: { connection: 'dev', sql: 'select 1' } });
  assert.equal(nope.result.isError, true);
  const ex = await rpc(srv, 'tools/call', { name: 'explain_query', arguments: { connection: 'prod', sql: 'select 1' } });
  assert.match(JSON.parse(ex.result.content[0].text).sql, /^EXPLAIN select 1$/);
  const exBad = await rpc(srv, 'tools/call', { name: 'explain_query', arguments: { connection: 'prod', sql: 'show tables' } });
  assert.equal(exBad.result.isError, true);
});

test('null and malformed messages get an error, not a crash', async () => {
  const srv = createServer(fake);
  assert.equal((await srv(null)).error.code, -32600);
  assert.equal((await srv({ id: 3, method: 'ping' })).error.code, -32600);
});

test('list_history goes through the backend with the named connection resolved', async () => {
  let got;
  const srv = createServer({ ...fake, history: (o) => { got = o; return { total: 0, entries: [] }; } });
  await rpc(srv, 'tools/call', { name: 'list_history', arguments: { search: 'x', connection: 'prod' } });
  assert.equal(got.connection, 'id1');
  await rpc(srv, 'tools/call', { name: 'list_history', arguments: {} });
  assert.equal(got.connection, null);
});
