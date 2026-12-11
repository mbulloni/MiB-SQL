import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { logMessage, newDoc } from '../actions';
import {
  addRow, duplicateRows, editCount, editTarget, emptyEdits, inline, isEdited, isHex, keyAfter, matchable, setCell, statements, toggleDelete, toHex, valueAt, type Edits,
} from '../edits';
import { editsBySet, isSsas, isTds, metaKey, useStore, type MetaEntry } from '../store';
import type { Cell, Doc, IndexInfo, ResultSet } from '../types';
import { openMenu, type MenuItem } from './ContextMenu';
import ResultGrid, { type GridCell, type GridEditing, type GridLayout, type GridSelection } from './ResultGrid';
import ChartView from './ChartView';
import PivotView from './PivotView';
import Icon from './Icon';
import { guessChart, guessPivot, kindOf, type ChartSpec, type PivotSpec } from '../pivot';
import { t, locale } from '../i18n';

interface Filter { col: number; op: 'eq' | 'ne'; value: Cell }

const shown = (v: Cell) => (v === null ? 'NULL' : String(v).length > 30 ? String(v).slice(0, 30) + '…' : String(v));
const INTEGER = new Set(['TINY', 'SHORT', 'LONG', 'INT', 'INT24', 'YEAR']);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const EXPAND_KEY = 'mibsql.gridExpand';
const READ_ONLY_SQL = /^\s*(\(\s*)?(select|with|show|table|values|desc|describe|explain)\b/i;

type Mode = 'grid' | 'chart' | 'pivot';
interface Viz { sig: string; mode: Mode; chart: ChartSpec; pivot: PivotSpec; heat: boolean }
/** Grid/chart/pivot choice per result tab, kept while the same columns come back (re-running a query keeps the chart). */
const vizByView = new Map<string, Viz>();
const signature = (columns: ResultSet['columns']) => columns.map((c) => `${c.name}:${c.type}`).join('|');

/** Grid of one result set with filtering, editing (single table with key) and export. */
export default function ResultView({ doc, set, sql, at }: { doc: Doc; set: ResultSet; sql: string; at: [number, number] }) {
  const [edits, setEditsState] = useState<Edits>(() => editsBySet.get(set) ?? emptyEdits());
  const [filters, setFilters] = useState<Filter[]>([]);
  const [search, setSearch] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expand, setExpandState] = useState(() => { try { return localStorage.getItem(EXPAND_KEY) === '1'; } catch { return false; } });
  const setExpand = (v: boolean) => { setExpandState(v); try { localStorage.setItem(EXPAND_KEY, v ? '1' : '0'); } catch { /* ignore */ } };
  const setEdits = (e: Edits) => { editsBySet.set(set, e); setEditsState(e); };
  // after an apply the set is replaced: start from its own (empty) edits, keep the filters
  useEffect(() => { setEditsState(editsBySet.get(set) ?? emptyEdits()); }, [set]);
  const vizKey = `${doc.id}/${at[0]}/${at[1]}`;
  const sig = signature(set.columns);
  const [viz, setVizState] = useState<Viz>(() => {
    const old = vizByView.get(vizKey);
    return old?.sig === sig ? old : { sig, mode: old?.mode ?? 'grid', chart: guessChart(set.columns, set.rows), pivot: guessPivot(set.columns, set.rows), heat: old?.heat ?? true };
  });
  const setViz = (p: Partial<Viz>) => setVizState((v) => { const n = { ...v, ...p }; vizByView.set(vizKey, n); return n; });

  const columns = set.columns;
  const rows = set.rows;
  const connId = doc.connId;
  const first = columns[0];
  const indexKey = connId && first?.orgTable && first.db ? metaKey.indexes(connId, first.db, first.orgTable) : null;
  const indexes = useStore((s) => (indexKey ? s.meta[indexKey] : undefined)) as MetaEntry<IndexInfo[]> | undefined;
  const connOpen = useStore((s) => (connId ? s.connState[connId]?.status === 'open' : false));
  useEffect(() => {
    if (indexKey && connOpen) useStore.getState().loadMeta(indexKey, () => api.meta.indexes(connId!, first.db, first.orgTable));
  }, [indexKey, connOpen]);
  const target = isSsas(connId) ? t('Sola lettura: connessione Analysis Services.') : isTds(connId) ? t('Sola lettura: connessione Microsoft Fabric / SQL Server.') : editTarget(columns, indexes?.error ? [] : indexes?.data);
  const canEdit = typeof target !== 'string' && connOpen;
  const insertOnly = typeof target !== 'string' && !!target.insertOnly;
  const pending = editCount(edits);

  // positions shown: result rows (not filtered out) then new rows, always visible
  const ids = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out: number[] = [];
    for (let r = 0; r < rows.length; r++) {
      const v = (c: number) => valueAt(rows, edits, r, c) ?? null;
      if (filters.some((f) => (f.op === 'eq') !== (v(f.col) === f.value || (v(f.col) !== null && f.value !== null && String(v(f.col)) === String(f.value))))) continue;
      if (q && !columns.some((_, c) => String(v(c) ?? '').toLowerCase().includes(q))) continue;
      out.push(r);
    }
    for (let k = 0; k < edits.inserted.length; k++) out.push(rows.length + k);
    return out;
  }, [rows, edits, filters, search, columns]);

  const gridRows = useMemo<GridCell[][]>(() => ids.map((r) => columns.map((_, c) => valueAt(rows, edits, r, c))), [ids, rows, edits, columns]);
  // rows a chart or pivot reads: the visible ones, pending edits included, deleted ones out
  const vizRows = useMemo<Cell[][]>(() => (viz.mode === 'grid' ? [] : ids.filter((r) => !edits.deleted.includes(r)).map((r) => columns.map((_, c) => valueAt(rows, edits, r, c) ?? null))),
    [viz.mode, ids, rows, edits, columns]);
  const vizNote = [
    set.truncated && t('calcolato sulle {0} righe caricate di {1}', rows.length.toLocaleString(locale()), set.total.toLocaleString(locale())),
    (search.trim() || filters.length > 0) && t('solo le righe filtrate'),
  ].filter(Boolean).join(' · ') || undefined;
  const chartFromPivot = (p: PivotSpec) => setViz({
    mode: 'chart',
    chart: { ...viz.chart, type: kindOf(columns[p.rows[0]], rows, p.rows[0]) === 'date' ? 'line' : 'column', x: p.rows[0], y: p.value, series: p.cols[0] ?? null, agg: p.value === null ? 'count' : p.agg },
  });

  const editing: GridEditing | undefined = canEdit ? {
    // binary values past 1 MB arrive truncated (…): those cells stay read-only
    // without a key (insert-only) only the new rows are editable
    canEdit: (c, i) => !(insertOnly && ids[i] < rows.length) && columns[c].type !== 'GEOMETRY' && (!columns[c].binary || !String(valueAt(rows, edits, ids[i], c) ?? '').endsWith('…')),
    edited: (i, c) => isEdited(rows, edits, ids[i], c),
    state: (i) => (ids[i] >= rows.length ? 'new' : edits.deleted.includes(ids[i]) ? 'deleted' : undefined),
    onEdit: (i, c, v) => {
      if (columns[c].binary && !isHex(v)) {
        api.confirm(t('Valore binario non valido'), t('Scrivere byte esadecimali (es. 0xDEADBEEF) o caricare un file dal visualizzatore.'), ['OK']);
        return;
      }
      setEdits(setCell(editsBySet.get(set) ?? edits, rows, ids[i], c, columns[c].binary ? toHex(v) : typed(c, v)));
    },
    onDeleteRows: (is) => setEdits(toggleDelete(edits, rows, is.map((i) => ids[i]).filter((p) => !insertOnly || p >= rows.length || matchable(columns, rows, p)))),
  } : undefined;

  // integers typed in the grid go as numbers (previews without quotes); DECIMAL/BIGINT stay strings for precision
  const typed = (c: number, v: Cell): Cell => (typeof v === 'string' && INTEGER.has(columns[c].type) && /^-?\d{1,15}$/.test(v.trim()) ? Number(v) : v);

  const stmts = () => statements(target as Exclude<typeof target, string>, columns, rows, edits);

  /** Applies in one transaction, then re-reads the touched rows (DEFAULTs, triggers, ON UPDATE). */
  const apply = async () => {
    if (typeof target === 'string' || !connId || !pending) return;
    setBusy(true);
    setPreview(null);
    try {
      const st = stmts();
      const res = await api.data.apply(connId, st);
      const inserts = res.slice(st.length - edits.inserted.length);
      const cols = columns.map((c) => '`' + c.orgName.replace(/`/g, '``') + '`').join(', ');
      const from = '`' + target.db.replace(/`/g, '``') + '`.`' + target.table.replace(/`/g, '``') + '`';
      const where = target.key.map((k) => '`' + columns[k].orgName.replace(/`/g, '``') + '` = ' + (columns[k].binary ? 'UNHEX(?)' : '?')).join(' AND ');
      const reread = async (key: Cell[] | null, fallback: Cell[]) => {
        if (!key) return fallback;
        const params = key.map((v, i) => (columns[target.key[i]].binary && typeof v === 'string' ? v.replace(/^0x/i, '') : v));
        try { return (await api.data.select(connId, `SELECT ${cols} FROM ${from} WHERE ${where} LIMIT 1`, params))[0] ?? fallback; } catch { return fallback; }
      };
      const merged = (r: number) => columns.map((_, c) => valueAt(rows, edits, r, c) ?? null);
      const next: Cell[][] = [];
      for (let r = 0; r < rows.length; r++) {
        if (edits.deleted.includes(r)) continue;
        next.push(edits.updates[r] ? await reread(keyAfter(target, columns, rows, edits, r, null), merged(r)) : rows[r]);
      }
      for (let k = 0; k < edits.inserted.length; k++) {
        const r = rows.length + k;
        next.push(await reread(keyAfter(target, columns, rows, edits, r, inserts[k]?.insertId ?? null), merged(r)));
      }
      const updated = Object.keys(edits.updates).filter((r) => !edits.deleted.includes(Number(r))).length;
      const counts = [
        updated && plural(updated, t('aggiornata'), t('aggiornate')),
        edits.inserted.length && plural(edits.inserted.length, t('inserita'), t('inserite')),
        edits.deleted.length && plural(edits.deleted.length, t('eliminata'), t('eliminate')),
      ].filter(Boolean).join(', ');
      const nextSet: ResultSet = { ...set, rows: next, total: set.total - edits.deleted.length + edits.inserted.length };
      editsBySet.delete(set);
      useStore.getState().updateDoc(doc.id, (d) => ({
        run: d.run && {
          ...d.run,
          results: d.run.results.map((x, i) => (i !== at[0] ? x : { ...x, sets: x.sets.map((s, j) => (j === at[1] ? nextSet : s)) })),
        },
      }));
      logMessage(doc.id, 'ok', t('Modifiche applicate a {0}, righe: {1}.', target.table, counts));
    } catch (err) {
      logMessage(doc.id, 'error', (err as Error).message);
      await api.confirm(t('Modifiche non applicate'), (err as Error).message, ['OK']);
    } finally {
      setBusy(false);
    }
  };

  const copy = (sel: GridSelection, headers: boolean) => {
    const lines = headers ? [sel.cols.map((c) => columns[c].name).join('\t')] : [];
    for (const i of sel.rows) lines.push(sel.cols.map((c) => { const v = gridRows[i][c]; return v === null || v === undefined ? '' : String(v); }).join('\t'));
    navigator.clipboard.writeText(lines.join('\n'));
  };

  const menu = (e: React.MouseEvent, sel: GridSelection, layout: GridLayout) => {
    const f = sel.focus;
    const v = f ? gridRows[f.row][f.col] ?? null : null;
    const items: MenuItem[] = [
      { label: t('Copia'), action: () => copy(sel, false), disabled: !sel.rows.length },
      { label: t('Copia con intestazioni'), action: () => copy(sel, true), disabled: !sel.rows.length },
    ];
    if (f) {
      items.push('sep',
        { label: t('Filtra per «{0}»', shown(v)), action: () => setFilters((fs) => [...fs, { col: f.col, op: 'eq', value: v }]) },
        { label: t('Escludi «{0}»', shown(v)), action: () => setFilters((fs) => [...fs, { col: f.col, op: 'ne', value: v }]) });
    }
    if (filters.length) items.push({ label: t('Rimuovi filtri'), action: () => setFilters([]) });
    if (f) {
      const other = sel.cols.find((c) => c !== f.col && kindOf(columns[c]) === 'number');
      items.push('sep',
        { label: t('Grafico per «{0}»', columns[f.col].name), action: () => setViz({ mode: 'chart', chart: { ...viz.chart, x: f.col, y: other ?? (viz.chart.y === f.col ? null : viz.chart.y), series: viz.chart.series === f.col ? null : viz.chart.series, type: viz.chart.type === 'scatter' ? 'column' : viz.chart.type } }) },
        { label: t('Pivot per «{0}»', columns[f.col].name), action: () => setViz({ mode: 'pivot', pivot: { ...viz.pivot, rows: [f.col], cols: viz.pivot.cols.filter((c) => c !== f.col), value: other ?? (viz.pivot.value === f.col ? null : viz.pivot.value) } }) });
    }
    items.push('sep',
      { label: t('Adatta larghezza colonne'), action: () => layout.fitColumns(sel.cols.length ? sel.cols : columns.map((_, i) => i)) },
      { label: t('Adatta altezza righe'), action: () => layout.fitRows(sel.rows.length ? sel.rows : gridRows.map((_, i) => i)) },
      { label: t('Ripristina dimensioni'), action: () => layout.reset() });
    if (editing) {
      const deleted = sel.rows.length > 0 && sel.rows.every((i) => editing.state(i) === 'deleted');
      items.push('sep',
        { label: t('Imposta NULL'), action: () => { let x = editsBySet.get(set) ?? edits; for (const i of sel.rows) for (const c of sel.cols) if (editing.state(i) !== 'deleted') x = setCell(x, rows, ids[i], c, null); setEdits(x); }, disabled: !sel.rows.length },
        { label: t('Aggiungi riga'), action: () => setEdits(addRow(edits)) },
        { label: t('Duplica righe'), action: () => setEdits(duplicateRows(edits, rows, columns, sel.rows.map((i) => ids[i]))), disabled: !sel.rows.length },
        { label: deleted ? t('Ripristina righe') : t('Elimina righe'), danger: !deleted, action: () => editing.onDeleteRows(sel.rows),
          disabled: !sel.rows.length || (insertOnly && !sel.rows.some((i) => ids[i] >= rows.length || matchable(columns, rows, ids[i]))),
          title: insertOnly && sel.rows.length && !sel.rows.some((i) => ids[i] >= rows.length || matchable(columns, rows, ids[i])) ? t('Righe con valori binari troncati o spaziali: non confrontabili senza chiave primaria.') : undefined });
    }
    openMenu(e, items);
  };

  const exportData = () => {
    const visible = ids.filter((r) => !edits.deleted.includes(r)).map((r) => columns.map((_, c) => valueAt(rows, edits, r, c) ?? null));
    const base = typeof target === 'string' ? (first?.orgTable || null) : target.table;
    useStore.getState().set({
      exportDialog: {
        columns,
        rows: visible,
        name: base || 'risultato',
        table: base || 'risultato',
        db: first?.db || null,
        query: connId && READ_ONLY_SQL.test(sql) ? { connId, db: doc.db, sql } : undefined,
        total: set.total,
        truncated: set.truncated,
        filtered: visible.length !== rows.length,
      },
    });
  };

  const discard = () => setEdits(emptyEdits());

  return (
    <div className="result-view">
      <div className="result-bar">
        <div className="seg" role="tablist">
          <button className={viz.mode === 'grid' ? 'active' : ''} onClick={() => setViz({ mode: 'grid' })} title={t('Griglia dei risultati')}><Icon name="grid" size={14} />{' '}{t('Griglia')}</button>
          <button className={viz.mode === 'chart' ? 'active' : ''} onClick={() => setViz({ mode: 'chart' })} title={t('Grafico delle righe visibili')}><Icon name="chart" size={14} />{' '}{t('Grafico')}</button>
          <button className={viz.mode === 'pivot' ? 'active' : ''} onClick={() => setViz({ mode: 'pivot' })} title={t('Tabella pivot delle righe visibili')}><Icon name="pivot" size={14} />{' '}{t('Pivot')}</button>
        </div>
        <input className="search" placeholder={t('Filtra righe…')} value={search} onChange={(e) => setSearch(e.target.value)} />
        {filters.map((f, i) => (
          <span key={i} className="chip">
            {columns[f.col].name} {f.op === 'eq' ? '=' : '≠'} {shown(f.value)}
            <button onClick={() => setFilters((fs) => fs.filter((_, j) => j !== i))}>×</button>
          </span>
        ))}
        {(search || filters.length > 0) && <span className="muted">{ids.length.toLocaleString(locale())}{' '}{t('di')}{' '}{(rows.length + edits.inserted.length).toLocaleString(locale())}</span>}
        <div className="spacer" />
        {canEdit ? <>
          {viz.mode === 'grid' && <button onClick={() => setEdits(addRow(edits))} title={t('Aggiungi riga')}>{t('+ Riga')}</button>}
          {insertOnly && <span className="muted" title={t('Senza chiave primaria le righe esistenti non si possono modificare; l\'eliminazione confronta tutte le colonne.')}>{t('Senza chiave primaria')}</span>}
          {pending > 0 && <>
            <span className="pending">{pending} {pending === 1 ? t('modifica') : t('modifiche')}</span>
            <button onClick={() => setPreview(stmts().map(inline).join(';\n') + ';')}>{t('Anteprima SQL')}</button>
            <button onClick={discard} disabled={busy}>{t('Annulla')}</button>
            <button className="primary" onClick={apply} disabled={busy}>{busy ? t('Applico…') : t('Applica')}</button>
          </>}
        </> : <span className="muted" title={typeof target === 'string' ? target : t('Connessione non aperta')}>🔒 {connOpen ? target as string : t('Sola lettura')}</span>}
        {viz.mode === 'grid' && <button className={expand ? 'active' : undefined} onClick={() => setExpand(!expand)}
          title={t('Righe alte quanto il contenuto: testo a capo, ritorni a capo e tabulazioni mantenuti')}>↕ {t('Righe intere')}</button>}
        {viz.mode !== 'pivot' && <button onClick={exportData} title={t('Esporta')}>{t('Esporta…')}</button>}
      </div>
      {viz.mode === 'chart' ? (
        <ChartView columns={columns} rows={vizRows} spec={viz.chart} onSpec={(chart) => setViz({ chart })} note={vizNote}
          name={(typeof target === 'string' ? first?.orgTable : target.table) || t('grafico')} />
      ) : viz.mode === 'pivot' ? (
        <PivotView columns={columns} rows={vizRows} spec={viz.pivot} onSpec={(pivot) => setViz({ pivot })} note={vizNote}
          heat={viz.heat} onHeat={(heat) => setViz({ heat })} onChart={() => chartFromPivot(viz.pivot)}
          onDrill={(fs) => { setSearch(''); setFilters(fs.map((f) => ({ ...f, op: 'eq' }))); setViz({ mode: 'grid' }); }}
          onExport={(tab) => useStore.getState().set({
            exportDialog: { columns: tab.columns, rows: tab.rows, name: 'pivot', table: 'pivot', db: null, total: tab.rows.length, truncated: false, filtered: false },
          })} />
      ) : <ResultGrid columns={columns} rows={gridRows} editing={editing} expand={expand} onMenu={menu} />}
      {preview !== null && (
        <div className="modal-back" onMouseDown={() => setPreview(null)}>
          <div className="modal viewer" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') setPreview(null); }}>
            <div className="modal-title">{t('Anteprima modifiche')}{' '}<span className="hint">{t('eseguite in un\'unica transazione')}</span></div>
            <textarea readOnly autoFocus value={preview} />
            <div className="modal-buttons">
              <button onClick={() => navigator.clipboard.writeText(preview)}>{t('Copia')}</button>
              <button onClick={() => { newDoc({ connId, db: doc.db, sql: `START TRANSACTION;\n${preview}\nCOMMIT;\n` }); setPreview(null); }}>{t('Apri nell\'editor')}</button>
              <div className="spacer" />
              <button onClick={() => setPreview(null)}>{t('Chiudi')}</button>
              <button className="primary" onClick={apply} disabled={busy}>{t('Applica')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
