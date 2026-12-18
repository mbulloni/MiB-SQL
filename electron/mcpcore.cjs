// MCP (Model Context Protocol) server core: JSON-RPC handling, tool definitions and the read-only guard.
// Pure on purpose (no electron, no database): the backend is injected, see mcp.cjs for the real one.
const { split } = require('./sqlsplit.cjs');

const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const DEFAULT_ROWS = 200;
const MAX_ROWS = 5000;
const CELL_MAX = 2000;

// Statements answered by one result set and never writing.
const READ_START = /^(select|with|show|desc|describe|explain|values|table)\b/i;

/** SQL with comments, strings and quoted identifiers blanked, to scan keywords without false hits in text. */
function blank(sql, backslash = true) {
  // with NO_BACKSLASH_ESCAPES a backslash is an ordinary character: the guard scans the text both ways
  const sq = backslash ? /'(?:[^'\\]|\\[\s\S]|'')*'/g : /'(?:[^']|'')*'/g;
  const dq = backslash ? /"(?:[^"\\]|\\[\s\S]|"")*"/g : /"(?:[^"]|"")*"/g;
  return sql
    .replace(sq, "''")
    .replace(dq, '""')
    .replace(/`(?:[^`]|``)*`/g, '``')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(?:--[ \t]|#)[^\n]*/g, ' ');
}

/**
 * Accepts exactly one statement that only reads. Defence in depth: the real barrier is the READ ONLY
 * transaction the backend runs it in, this guard gives a clear message before reaching the server.
 */
function guard(sql) {
  const text = String(sql ?? '').trim();
  if (!text) throw new Error('Empty SQL.');
  // executable comments (/*! … */, /*M! … */) hide code from any scan: refuse them
  if (/\/\*!|\/\*M!/.test(text)) throw new Error('Executable comments (/*! … */) are not allowed.');
  const parts = split(text).filter((s) => blank(s.sql).trim() !== '');
  if (parts.length !== 1) throw new Error('Exactly one SQL statement is allowed per call.');
  const one = parts[0].sql.trim().replace(/;+\s*$/, '');
  for (const code of [blank(one).trim(), blank(one, false).trim()]) {
    if (!READ_START.test(code.replace(/^\(\s*/, ''))) throw new Error('Only read statements are allowed (SELECT, WITH, SHOW, DESCRIBE, EXPLAIN, VALUES, TABLE).');
    if (/\binto\s+(outfile|dumpfile)\b/i.test(code)) throw new Error('INTO OUTFILE / INTO DUMPFILE are not allowed.');
    if (/\bfor\s+update\b|\block\s+in\s+share\s+mode\b|\bfor\s+share\b/i.test(code)) throw new Error('Locking reads are not allowed.');
    // WITH can lead into a write (WITH … DELETE) and EXPLAIN ANALYZE runs one; these are reserved words, so a bare one is never a name
    if (/^\(?\s*(with|explain)\b/i.test(code) && /\b(delete|update)\b|\binsert\b(?!\s*\()|\breplace\s+into\b/i.test(code)) throw new Error('Only read statements are allowed.');
    if (/\bload_file\s*\(/i.test(code)) throw new Error('LOAD_FILE() is not allowed.');
  }
  return one;
}

const str = (description) => ({ type: 'string', description });
const CONN = str('Connection name or id, from list_connections.');
const DB = str('Database (schema) name.');

const TOOLS = [
  { name: 'list_connections', description: 'MiB-SQL connections the user exposed to MCP (read-only). Only MariaDB/MySQL connections.', inputSchema: { type: 'object', properties: {} } },
  { name: 'test_connection', description: 'Open a connection and report server version and current user.', inputSchema: { type: 'object', properties: { connection: CONN }, required: ['connection'] } },
  { name: 'list_databases', description: 'Databases of a connection.', inputSchema: { type: 'object', properties: { connection: CONN }, required: ['connection'] } },
  { name: 'list_tables', description: 'Tables (engine, estimated rows, comment), views, procedures, functions, triggers and events of a database.', inputSchema: { type: 'object', properties: { connection: CONN, database: DB }, required: ['connection', 'database'] } },
  { name: 'describe_table', description: 'Columns, indexes, foreign keys and CREATE statement of a table or view.', inputSchema: { type: 'object', properties: { connection: CONN, database: DB, table: str('Table or view name.') }, required: ['connection', 'database', 'table'] } },
  {
    name: 'run_query',
    description: `Run ONE read-only statement (SELECT, WITH, SHOW, DESCRIBE, EXPLAIN, VALUES, TABLE). Executed in a READ ONLY transaction with a time limit; the result is cut at max_rows (default ${DEFAULT_ROWS}, at most ${MAX_ROWS}), "total" is the real row count.`,
    inputSchema: { type: 'object', properties: { connection: CONN, database: str('Default database for unqualified names (optional).'), sql: str('The statement.'), max_rows: { type: 'integer', minimum: 1, maximum: MAX_ROWS } }, required: ['connection', 'sql'] },
  },
  { name: 'explain_query', description: 'EXPLAIN of a read statement, to review the plan and the indexes used. Does not run the query.', inputSchema: { type: 'object', properties: { connection: CONN, database: str('Default database (optional).'), sql: str('A SELECT or WITH statement.') }, required: ['connection', 'sql'] } },
  { name: 'list_history', description: 'Statements the user ran in MiB-SQL, newest first (passwords already masked).', inputSchema: { type: 'object', properties: { search: str('Words that must all appear in the SQL, connection or database.'), connection: str('Limit to one connection (name or id).'), status: { type: 'string', enum: ['all', 'ok', 'error'] }, limit: { type: 'integer', minimum: 1, maximum: 200 } } } },
  { name: 'list_snippets', description: 'The user\'s saved SQL snippets (prefix, name, body).', inputSchema: { type: 'object', properties: {} } },
];

const text = (value) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) }] });
const failure = (message) => ({ content: [{ type: 'text', text: message }], isError: true });

const clip = (v) => (typeof v === 'string' && v.length > CELL_MAX ? `${v.slice(0, CELL_MAX)}… (${v.length} chars)` : v);

function intIn(v, fallback, max) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : fallback;
}

/** Handler of one tool call; throws Error for any user-visible problem. */
async function callTool(backend, name, a = {}) {
  switch (name) {
    case 'list_connections': return backend.connections();
    case 'test_connection': return backend.test(backend.resolve(a.connection));
    case 'list_databases': return backend.databases(backend.resolve(a.connection));
    case 'list_tables': return backend.objects(backend.resolve(a.connection), String(a.database ?? ''));
    case 'describe_table': return backend.table(backend.resolve(a.connection), String(a.database ?? ''), String(a.table ?? ''));
    case 'run_query':
    case 'explain_query': {
      const id = backend.resolve(a.connection);
      let sql = guard(a.sql);
      if (name === 'explain_query') {
        if (!/^\(?\s*(select|with|table|values)\b/i.test(blank(sql).trim())) throw new Error('EXPLAIN works on SELECT or WITH statements here.');
        sql = `EXPLAIN ${sql}`;
      }
      const r = await backend.query(id, a.database ? String(a.database) : null, sql, { maxRows: intIn(a.max_rows, DEFAULT_ROWS, MAX_ROWS) });
      return { ...r, rows: r.rows.map((row) => row.map(clip)) };
    }
    case 'list_history': return backend.history({ search: a.search ? String(a.search) : '', connection: a.connection ? backend.resolve(a.connection) : null, status: a.status, limit: intIn(a.limit, 30, 200) });
    case 'list_snippets': return backend.snippets();
    default: throw new Error(`Unknown tool: ${name}`);
  }
}

const INSTRUCTIONS = 'Read-only access to the MariaDB/MySQL connections the user exposed in MiB-SQL. Start with list_connections, then list_databases / list_tables / describe_table before writing queries. run_query accepts one read statement and returns at most max_rows rows.';

/** Returns `handle(message)`: resolves with the JSON-RPC response, or null for notifications. */
function createServer(backend, { name = 'mib-sql', version = '0.0.0' } = {}) {
  return async function handle(msg) {
    const reply = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
    const error = (code, message) => ({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code, message } });
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return error(-32600, 'Invalid request');
    if (msg.id === undefined) return null; // notification (initialized, cancelled…)
    switch (msg.method) {
      case 'initialize': {
        const asked = msg.params?.protocolVersion;
        return reply({ protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0], capabilities: { tools: {} }, serverInfo: { name, version }, instructions: INSTRUCTIONS });
      }
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: TOOLS });
      case 'tools/call': {
        const tool = msg.params?.name;
        if (!TOOLS.some((x) => x.name === tool)) return error(-32602, `Unknown tool: ${tool}`);
        try { return reply(text(await callTool(backend, tool, msg.params?.arguments))); } catch (err) { return reply(failure(err?.message ?? String(err))); }
      }
      default: return error(-32601, `Method not found: ${msg.method}`);
    }
  };
}

module.exports = { guard, blank, createServer, TOOLS, DEFAULT_ROWS, MAX_ROWS };
