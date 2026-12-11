// Pending grid edits and the SQL that applies them. Pure functions (no React, no IPC) so they run in tests.
import type { ApplyStmt, Cell, Column, IndexInfo } from './types';
import { t } from './i18n.ts';

/** Row positions: 0..n-1 are the result's rows, n+k is the k-th inserted row. */
export interface Edits {
  updates: Record<number, Record<number, Cell>>;
  deleted: number[];
  inserted: Record<number, Cell>[]; // only the columns the user set; the others get their DEFAULT
}

export interface EditTarget {
  db: string;
  table: string;
  key: number[]; // result columns of the primary (or NOT NULL unique) key
  insertOnly?: boolean; // no usable key: new rows can be inserted, existing ones cannot be updated; DELETE matches every column (like HeidiSQL)
}

export const emptyEdits = (): Edits => ({ updates: {}, deleted: [], inserted: [] });

export const editCount = (e: Edits) =>
  Object.keys(e.updates).filter((r) => !e.deleted.includes(Number(r))).length + e.deleted.length + e.inserted.length;

const qi = (s: string) => '`' + s.replace(/`/g, '``') + '`';

/** Base table of a result when every column comes from it, otherwise why it cannot be edited. */
export function baseTable(columns: Column[]): { db: string; table: string } | string {
  if (!columns.length) return t('Nessuna colonna.');
  const { db, orgTable } = columns[0];
  if (!orgTable || !db) return t('Sola lettura: il risultato non proviene da una tabella.');
  if (columns.some((c) => c.orgTable !== orgTable || c.db !== db || !c.orgName)) return t('Sola lettura: colonne da più tabelle o espressioni.');
  const names = columns.map((c) => c.orgName.toLowerCase());
  if (new Set(names).size !== names.length) return t('Sola lettura: colonne ripetute.');
  return { db, table: orgTable };
}

/** Primary key, else the first unique index on NOT NULL columns, all present in the result. */
export function editTarget(columns: Column[], indexes: IndexInfo[] | undefined): EditTarget | string {
  const base = baseTable(columns);
  if (typeof base === 'string') return base;
  if (!indexes) return t('Lettura della chiave primaria…');
  const at = (name: string) => columns.findIndex((c) => c.orgName.toLowerCase() === name.toLowerCase());
  const candidates = [...indexes.filter((i) => i.primary), ...indexes.filter((i) => i.unique && !i.primary)];
  for (const ix of candidates) {
    const key = ix.columns.map(at);
    if (key.every((k) => k >= 0) && (ix.primary || key.every((k) => columns[k].notNull))) return { ...base, key };
  }
  const pk = indexes.find((i) => i.primary);
  if (pk) return t('Sola lettura: aggiungere al risultato la chiave primaria ({0}).', pk.columns.join(', '));
  // no primary key and no NOT NULL unique key: rows cannot be addressed, but INSERT needs no key
  return { ...base, key: [], insertOnly: true };
}

/** Value shown at a row/column with pending edits applied; undefined = DEFAULT of a new row. */
export function valueAt(rows: Cell[][], e: Edits, r: number, c: number): Cell | undefined {
  if (r < rows.length) {
    const u = e.updates[r];
    return u && c in u ? u[c] : rows[r][c];
  }
  const ins = e.inserted[r - rows.length];
  return ins && c in ins ? ins[c] : undefined;
}

export const isEdited = (rows: Cell[][], e: Edits, r: number, c: number) => (r < rows.length ? !!e.updates[r] && c in e.updates[r] : !!e.inserted[r - rows.length] && c in e.inserted[r - rows.length]);

const same = (a: Cell, b: Cell) => a === b || (a !== null && b !== null && String(a) === String(b));

export function setCell(e: Edits, rows: Cell[][], r: number, c: number, v: Cell): Edits {
  if (r >= rows.length) {
    const inserted = e.inserted.map((x, k) => (k === r - rows.length ? { ...x, [c]: v } : x));
    return { ...e, inserted };
  }
  const row = { ...e.updates[r] };
  if (same(rows[r][c], v)) delete row[c]; else row[c] = v;
  const updates = { ...e.updates };
  if (Object.keys(row).length) updates[r] = row; else delete updates[r];
  return { ...e, updates };
}

export const addRow = (e: Edits): Edits => ({ ...e, inserted: [...e.inserted, {}] });

/** New rows that copy the given positions (pending edits included). AUTO_INCREMENT and geometry columns, and binary values
 *  truncated for display, are left out: the server fills them in. Rows marked deleted are skipped. */
export function duplicateRows(e: Edits, rows: Cell[][], columns: Column[], positions: number[]): Edits {
  const copies: Record<number, Cell>[] = [];
  for (const r of [...positions].sort((a, b) => a - b)) {
    if (e.deleted.includes(r)) continue;
    const copy: Record<number, Cell> = {};
    columns.forEach((col, c) => {
      const v = valueAt(rows, e, r, c);
      if (v === undefined || col.autoIncrement || col.type === 'GEOMETRY') return;
      if (col.binary && typeof v === 'string' && v.endsWith('…')) return;
      copy[c] = v;
    });
    copies.push(copy);
  }
  return { ...e, inserted: [...e.inserted, ...copies] };
}

/** Marks result rows deleted (again: restored); new rows are dropped. */
export function toggleDelete(e: Edits, rows: Cell[][], positions: number[]): Edits {
  const own = positions.filter((r) => r < rows.length);
  const allDeleted = own.length > 0 && own.every((r) => e.deleted.includes(r));
  const deleted = allDeleted ? e.deleted.filter((r) => !own.includes(r)) : [...new Set([...e.deleted, ...own])];
  const drop = new Set(positions.filter((r) => r >= rows.length).map((r) => r - rows.length));
  return { ...e, deleted, inserted: e.inserted.filter((_, k) => !drop.has(k)) };
}

/** Without a key a row can be deleted only if every column can be compared: no spatial values, no truncated binaries. */
export const matchable = (columns: Column[], rows: Cell[][], r: number) =>
  columns.every((c, j) => c.type !== 'GEOMETRY' && !(c.binary && String(rows[r][j] ?? '').endsWith('…')));

/** Parameterized statements: deletes, then updates, then inserts (frees unique values before reusing them). */
/** Binary values travel as 0x… hex: written with UNHEX(?) so they reach the column as bytes. */
export const isHex = (v: Cell) => v === null || (typeof v === 'string' && /^(0x)?([0-9a-f]{2})*$/i.test(v));
export const toHex = (v: Cell): Cell => (v === null ? null : '0x' + String(v).replace(/^0x/i, '').toUpperCase());

export function statements(t: EditTarget, columns: Column[], rows: Cell[][], e: Edits): ApplyStmt[] {
  const table = `${qi(t.db)}.${qi(t.table)}`;
  const col = (c: number) => qi(columns[c].orgName);
  const ph = (c: number) => (columns[c].binary ? 'UNHEX(?)' : '?');
  const val = (c: number, v: Cell) => (columns[c].binary && typeof v === 'string' ? v.replace(/^0x/i, '') : v);
  const where = (r: number) => ({ sql: t.key.map((k) => `${col(k)} = ${ph(k)}`).join(' AND '), params: t.key.map((k) => val(k, rows[r][k])) });
  // no key: the row is matched on all its columns (NULL-safe); LIMIT 1 removes one of any identical copies
  const whereAll = (r: number) => ({ sql: columns.map((_, c) => `${col(c)} <=> ${ph(c)}`).join(' AND '), params: columns.map((_, c) => val(c, rows[r][c])) });
  const out: ApplyStmt[] = [];
  for (const r of [...e.deleted].sort((a, b) => a - b)) {
    if (r >= rows.length) continue;
    const w = t.insertOnly ? whereAll(r) : where(r);
    out.push({ sql: `DELETE FROM ${table} WHERE ${w.sql} LIMIT 1`, params: w.params, expectOne: true });
  }
  for (const [rs, vals] of Object.entries(e.updates)) {
    const r = Number(rs);
    if (e.deleted.includes(r) || t.insertOnly) continue;
    const cs = Object.keys(vals).map(Number).sort((a, b) => a - b);
    const w = where(r);
    out.push({ sql: `UPDATE ${table} SET ${cs.map((c) => `${col(c)} = ${ph(c)}`).join(', ')} WHERE ${w.sql} LIMIT 1`, params: [...cs.map((c) => val(c, vals[c])), ...w.params], expectOne: true });
  }
  for (const ins of e.inserted) {
    const cs = Object.keys(ins).map(Number).sort((a, b) => a - b);
    out.push({ sql: `INSERT INTO ${table} (${cs.map(col).join(', ')}) VALUES (${cs.map(ph).join(', ')})`, params: cs.map((c) => val(c, ins[c])) });
  }
  return out;
}

/** SQL literal for previews and exports; numbers raw, strings quoted with MariaDB escapes. */
export function literal(v: Cell): string {
  if (v === null) return 'NULL';
  if (typeof v === 'number') return String(v);
  if (/^0x[0-9A-F]+$/i.test(v)) return v;
  return "'" + v.replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\0/g, '\\0') + "'";
}

/** Statement with its parameters inlined (placeholders inside backticks are left alone). */
export function inline(st: ApplyStmt): string {
  let out = '';
  let p = 0;
  let quoted = false;
  for (const ch of st.sql) {
    if (ch === '`') quoted = !quoted;
    out += ch === '?' && !quoted ? literal(st.params[p++] ?? null) : ch;
  }
  return out;
}

/** Key values that identify a row after the apply (insertId fills a single AUTO_INCREMENT key). */
export function keyAfter(t: EditTarget, columns: Column[], rows: Cell[][], e: Edits, r: number, insertId: string | null): Cell[] | null {
  if (!t.key.length) return null; // insert-only target: the new row cannot be re-read
  const vals = t.key.map((k) => {
    const v = valueAt(rows, e, r, k);
    if (v !== undefined && v !== null) return v;
    return t.key.length === 1 && columns[k].autoIncrement && insertId ? insertId : null;
  });
  return vals.some((v) => v === null) ? null : vals;
}
