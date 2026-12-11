import { useEffect, useMemo, useState } from 'react';
import { api, type CopyResult } from '../api';
import { selectTop, setDocTarget } from '../actions';
import { createSql, newId, type TableDef } from '../design';
import { loadDatabases, metaKey, useStore, type MetaEntry } from '../store';
import type { Cell, Column, ColumnInfo, DbObjects } from '../types';
import ResultGrid from './ResultGrid';
import { t, tn, locale } from '../i18n';

const n = (x: number) => x.toLocaleString(locale());
const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} kB`);
const close = () => useStore.getState().set({ task: null });

function useProgress(id: string) {
  const [p, setP] = useState<Record<string, number | string>>({});
  useEffect(() => api.tasks.onProgress((x) => { if (x.id === id) setP(x); }), [id]);
  return p;
}

function Modal({ title, busy, children, buttons, wide, medium }: { title: string; busy?: boolean; children: React.ReactNode; buttons: React.ReactNode; wide?: boolean; medium?: boolean }) {
  return (
    <div className="modal-back" onMouseDown={() => !busy && close()}>
      <div className={`modal ${wide ? 'wizard' : medium ? 'medium' : 'small'}`} onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape' && !busy) close(); }}>
        <div className="modal-title">{title}</div>
        <div className="form">{children}</div>
        <div className="modal-buttons">{buttons}</div>
      </div>
    </div>
  );
}

export function BackupDialog({ connId, db }: { connId: string; db: string }) {
  const [id] = useState(() => newId('task'));
  const p = useProgress(id);
  const objects = useStore((s) => s.meta[metaKey.objects(connId, db)]) as MetaEntry<DbObjects> | undefined;
  useEffect(() => { useStore.getState().loadMeta(metaKey.objects(connId, db), () => api.meta.objects(connId, db)); }, []);
  const [o, setO] = useState({ structure: true, data: true, routines: true, dropTables: true, createDatabase: false, stripDefiner: true, gzip: false, batch: 100 });
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [state, setState] = useState<{ busy?: boolean; done?: { file: string; size: number }; error?: string }>({});
  const tables = objects?.data?.tables.map((t) => t.name) ?? [];
  const set = (k: keyof typeof o) => (e: React.ChangeEvent<HTMLInputElement>) => setO({ ...o, [k]: e.target.type === 'number' ? Number(e.target.value) || 1 : e.target.checked });
  const run = async () => {
    setState({ busy: true });
    try {
      const r = await api.tasks.dump(id, connId, db, { ...o, tables: skip.size ? tables.filter((t) => !skip.has(t)) : undefined });
      setState(r ? { done: r } : {});
    } catch (err) { setState({ error: (err as Error).message }); }
  };
  return (
    <Modal title={t('Backup di {0}', db)} busy={state.busy} buttons={<>
      {state.done && <button onClick={() => api.showItem(state.done!.file)}>{t('Mostra nella cartella')}</button>}
      <div className="spacer" />
      <button onClick={close} disabled={state.busy}>{state.done ? t('Chiudi') : t('Annulla')}</button>
      {!state.done && <button className="primary" disabled={state.busy || (!o.structure && !o.data)} onClick={run}>{t('Esegui backup…')}</button>}
    </>}>
      <div className="cols2">
        <label className="check"><input type="checkbox" checked={o.structure} onChange={set('structure')} />{' '}{t('Struttura (CREATE TABLE)')}</label>
        <label className="check"><input type="checkbox" checked={o.data} onChange={set('data')} />{' '}{t('Dati (INSERT)')}</label>
        <label className="check"><input type="checkbox" checked={o.routines} disabled={!o.structure} onChange={set('routines')} />{' '}{t('Viste, routine, trigger, eventi')}</label>
        <label className="check"><input type="checkbox" checked={o.dropTables} disabled={!o.structure} onChange={set('dropTables')} />{' '}{t('DROP prima di CREATE')}</label>
        <label className="check"><input type="checkbox" checked={o.createDatabase} onChange={set('createDatabase')} /> CREATE DATABASE e USE</label>
        <label className="check"><input type="checkbox" checked={o.stripDefiner} onChange={set('stripDefiner')} />{' '}{t('Rimuovi DEFINER (portabile)')}</label>
        <label className="check"><input type="checkbox" checked={o.gzip} onChange={set('gzip')} />{' '}{t('Comprimi (.sql.gz)')}</label>
        <label>{t('Righe per INSERT')}<input type="number" min={1} value={o.batch} onChange={set('batch')} /></label>
      </div>
      {tables.length > 0 && (
        <details>
          <summary>{t('Tabelle (')}{tables.length - skip.size}{' '}{t('di')}{' '}{tables.length})</summary>
          <div className="table-pick">
            {tables.map((t) => (
              <label key={t} className="check"><input type="checkbox" checked={!skip.has(t)} onChange={(e) => { const s = new Set(skip); if (e.target.checked) s.delete(t); else s.add(t); setSkip(s); }} /> {t}</label>
            ))}
          </div>
        </details>
      )}
      {state.busy && <div className="status">{t('Backup in corso…')}{' '}{p.total ? `tabella ${p.done}/${p.total}${p.table ? ` (${p.table}${p.rows ? `, ${n(Number(p.rows))} righe` : ''})` : ''}` : ''}</div>}
      {state.error && <div className="status error">{state.error}</div>}
      {state.done && <div className="status ok">{t('Backup completato:')}{' '}{state.done.file} ({size(state.done.size)})</div>}
    </Modal>
  );
}

export function RestoreDialog({ connId, db }: { connId: string; db: string | null }) {
  const [id] = useState(() => newId('task'));
  const p = useProgress(id);
  const dbs = useStore((s) => s.meta[metaKey.databases(connId)]) as MetaEntry<string[]> | undefined;
  useEffect(() => { loadDatabases(connId); }, []);
  const [target, setTarget] = useState(db ?? '');
  const [file, setFile] = useState<string | null>(null);
  const [cont, setCont] = useState(false);
  const [state, setState] = useState<{ busy?: boolean; done?: { statements: number; errors: { statement: number; message: string; sql: string }[] }; error?: string }>({});
  const run = async () => {
    if (!file) return;
    if ((await api.confirm(t('Eseguire {0}{1}?', file.split('/').pop(), target ? ` su ${target}` : ''), t('Lo script può creare, modificare o eliminare oggetti e dati. Le istruzioni DDL non si possono annullare.'), [t('Esegui'), t('Annulla')])) !== 0) return;
    setState({ busy: true });
    try {
      const r = await api.tasks.restore(id, connId, target || null, file, { continueOnError: cont });
      setState({ done: r });
    } catch (err) { setState({ error: (err as Error).message }); }
    useStore.getState().dropMeta(`${connId}/`);
  };
  const pct = p.total ? Math.round((Number(p.bytes) / Number(p.total)) * 100) : 0;
  return (
    <Modal title={t('Ripristina / esegui file SQL')} busy={state.busy} buttons={<>
      <div className="spacer" />
      <button onClick={close} disabled={state.busy}>{state.done ? t('Chiudi') : t('Annulla')}</button>
      {!state.done && <button className="primary" disabled={!file || state.busy} onClick={run}>{t('Esegui')}</button>}
    </>}>
      <label>{t('File (.sql o .sql.gz)')}
        <div className="row"><input readOnly value={file ?? ''} placeholder={t('nessun file')} className="grow" /><button type="button" onClick={async () => setFile(await api.pickFile('sql'))}>{t('Sfoglia…')}</button></div>
      </label>
      <label>{t('Database di destinazione')}
        <select value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="">{t('(quello indicato nello script)')}</option>
          {(dbs?.data ?? []).map((d) => <option key={d}>{d}</option>)}
        </select>
      </label>
      <label className="check"><input type="checkbox" checked={cont} onChange={(e) => setCont(e.target.checked)} />{' '}{t('Continua dopo un errore (fino a 1000)')}</label>
      {state.busy && <><div className="progress"><div style={{ width: `${pct}%` }} /></div><div className="note">{pct}% · {n(Number(p.statements ?? 0))}{' '}{t('istruzioni')}{Number(p.errors) ? ` · ${p.errors} errori` : ''}</div></>}
      {state.error && <div className="status error">{state.error}</div>}
      {state.done && <div className={`status ${state.done.errors.length ? 'error' : 'ok'}`}>{t('Eseguite')}{' '}{n(state.done.statements)}{' '}{t('istruzioni')}{state.done.errors.length ? `, ${state.done.errors.length} errori` : ''}.</div>}
      {!!state.done?.errors.length && <div className="errors">{state.done.errors.slice(0, 20).map((e) => <div key={e.statement}><b>#{e.statement}</b> {e.message}<code>{e.sql.slice(0, 120)}</code></div>)}</div>}
    </Modal>
  );
}

interface Preview { format: string; delimiter?: string; sheets: string[]; columns: string[]; types: string[]; rows: Cell[][]; size: number }

export function ImportWizard({ connId, db, table }: { connId: string; db: string; table?: string }) {
  const [id] = useState(() => newId('task'));
  const p = useProgress(id);
  const objects = useStore((s) => s.meta[metaKey.objects(connId, db)]) as MetaEntry<DbObjects> | undefined;
  useEffect(() => { useStore.getState().loadMeta(metaKey.objects(connId, db), () => api.meta.objects(connId, db)); }, []);
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<string | null>(null);
  const [opts, setOpts] = useState({ delimiter: '', encoding: 'utf8', header: true, sheet: 0, decimalComma: false, dmy: false, nulls: '' });
  const [pv, setPv] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'new' | 'existing'>(table ? 'existing' : 'new');
  const [name, setName] = useState('');
  const [existing, setExisting] = useState(table ?? '');
  const [addId, setAddId] = useState(true);
  const [map, setMap] = useState<{ target: string; type: string }[]>([]);
  const [insertMode, setInsertMode] = useState<'insert' | 'ignore' | 'replace'>('insert');
  const [truncate, setTruncate] = useState(false);
  const [state, setState] = useState<{ busy?: boolean; done?: number; error?: string }>({});
  const targetCols = useStore((s) => (existing ? s.meta[metaKey.columns(connId, db, existing)] : undefined)) as MetaEntry<ColumnInfo[]> | undefined;

  const readOpts = () => ({
    delimiter: opts.delimiter || undefined, encoding: opts.encoding, header: opts.header, sheet: opts.sheet,
    decimalComma: opts.decimalComma, dmy: opts.dmy, nullValues: ['', ...opts.nulls.split(',').map((x) => x.trim()).filter(Boolean)],
  });
  const load = async (f = file) => {
    if (!f) return;
    setError(null);
    try {
      const r = await api.tasks.importPreview(f, readOpts());
      setPv(r);
      if (!opts.delimiter && r.delimiter) setOpts((o) => ({ ...o, delimiter: r.delimiter! }));
      setMap(r.columns.map((c, i) => ({ target: c, type: r.types[i] })));
      if (!name) setName(f.split('/').pop()!.replace(/\.[^.]+$/, '').replace(/[^\w]+/g, '_').toLowerCase().slice(0, 60));
    } catch (err) { setError((err as Error).message); setPv(null); }
  };
  useEffect(() => { if (file) load(); }, [opts.delimiter, opts.encoding, opts.header, opts.sheet, opts.decimalComma, opts.dmy]);

  // existing table: map by name (case-insensitive), the rest ignored
  useEffect(() => {
    if (mode !== 'existing' || !existing || !pv) return;
    useStore.getState().loadMeta(metaKey.columns(connId, db, existing), () => api.meta.columns(connId, db, existing)).then((cols) => {
      const names = (cols ?? []).map((c) => c.name);
      setMap(pv.columns.map((c, i) => ({ target: names.find((x) => x.toLowerCase() === c.toLowerCase()) ?? '', type: pv.types[i] })));
    });
  }, [mode, existing, pv]);

  const grid = useMemo(() => pv && {
    columns: pv.columns.map((c, i): Column => ({ name: `${c} · ${pv.types[i]}`, table: '', orgTable: '', orgName: c, db: '', type: /int|dec|double/.test(pv.types[i]) ? 'DECIMAL' : 'VAR_STRING', length: 0, scale: 0, binary: false, notNull: false, autoIncrement: false })),
    rows: pv.rows,
  }, [pv]);

  const newTableDef = (): TableDef => {
    const cols = map.filter((m) => m.target).map((m) => ({ id: newId('c'), orig: null, name: m.target, type: m.type, nullable: true, default: null, autoIncrement: false, onUpdate: '', collation: '', comment: '', generated: null, check: null }));
    const id = addId ? [{ id: 'idcol', orig: null, name: 'id', type: 'int unsigned', nullable: false, default: null, autoIncrement: true, onUpdate: '', collation: '', comment: '', generated: null, check: null }] : [];
    return {
      db, name, engine: 'InnoDB', collation: 'utf8mb4_unicode_ci', comment: '',
      columns: [...id, ...cols], indexes: addId ? [{ id: 'pk', orig: null, name: 'PRIMARY', kind: 'PRIMARY', columns: [{ col: 'idcol', len: null }], comment: '' }] : [], foreignKeys: [], checks: [], partitioning: null,
    };
  };
  const tables = objects?.data?.tables.map((t) => t.name) ?? [];
  const nameTaken = mode === 'new' && tables.includes(name);
  const ready = pv && (mode === 'new' ? name && !nameTaken && map.some((m) => m.target) : existing && map.some((m) => m.target));

  const run = async () => {
    if (!pv || !file) return;
    if (truncate && (await api.confirm(t('Svuotare {0} prima dell\'importazione?', existing), t('Tutte le righe attuali verranno eliminate.'), [t('Svuota e importa'), t('Annulla')])) !== 0) return;
    setState({ busy: true });
    try {
      const r = await api.tasks.importRun(id, connId, file, {
        ...readOpts(), format: pv.format, delimiter: pv.delimiter, db, table: mode === 'new' ? name : existing,
        createSql: mode === 'new' ? createSql(newTableDef()) : undefined, truncate: mode === 'existing' && truncate, mode: insertMode,
        mapping: map.map((m, i) => ({ source: i, target: m.target })),
      });
      setState({ done: r.rows });
      useStore.getState().dropMeta(`${connId}/${db}/`);
    } catch (err) { setState({ error: (err as Error).message }); }
  };

  const finalTable = mode === 'new' ? name : existing;
  return (
    <Modal wide title={t('Importa dati in {0}', db)} busy={state.busy} buttons={<>
      {step > 1 && !state.busy && state.done === undefined && <button onClick={() => setStep(step - 1)}>{t('Indietro')}</button>}
      <div className="spacer" />
      <button onClick={close} disabled={state.busy}>{state.done !== undefined ? t('Chiudi') : t('Annulla')}</button>
      {state.done !== undefined && <button className="primary" onClick={() => { close(); selectTop(connId, db, finalTable); }}>{t('Apri')}{' '}{finalTable}</button>}
      {step === 1 && <button className="primary" disabled={!pv} onClick={() => setStep(2)}>{t('Avanti')}</button>}
      {step === 2 && state.done === undefined && <button className="primary" disabled={!ready || state.busy} onClick={run}>{state.busy ? t('Importazione…') : t('Importa')}</button>}
    </>}>
      <div className="steps"><span className={step === 1 ? 'on' : ''}>{t('1 · File')}</span><span className={step === 2 ? 'on' : ''}>{t('2 · Destinazione e colonne')}</span></div>
      {step === 1 && <>
        <label>{t('File (CSV, Excel, JSON)')}
          <div className="row"><input readOnly className="grow" value={file ?? ''} placeholder={t('nessun file')} />
            <button type="button" onClick={async () => { const f = await api.pickFile('data'); if (f) { setFile(f); setOpts((o) => ({ ...o, delimiter: '' })); setName(''); load(f); } }}>{t('Sfoglia…')}</button></div>
        </label>
        {pv && <div className="row wrap">
          {pv.format === 'csv' && <>
            <label>{t('Separatore')}<select value={opts.delimiter} onChange={(e) => setOpts({ ...opts, delimiter: e.target.value })}>
              <option value=";">;</option><option value=",">,</option><option value={'\t'}>{t('Tab')}</option><option value="|">|</option>
            </select></label>
            <label>{t('Codifica')}<select value={opts.encoding} onChange={(e) => setOpts({ ...opts, encoding: e.target.value })}><option value="utf8">UTF-8</option><option value="latin1">{t('Latin-1 (Windows)')}</option></select></label>
          </>}
          {pv.format === 'xlsx' && pv.sheets.length > 1 && <label>{t('Foglio')}<select value={opts.sheet} onChange={(e) => setOpts({ ...opts, sheet: Number(e.target.value) })}>{pv.sheets.map((s, i) => <option key={i} value={i}>{s}</option>)}</select></label>}
          <label className="check"><input type="checkbox" checked={opts.header} onChange={(e) => setOpts({ ...opts, header: e.target.checked })} />{' '}{t('Prima riga = intestazioni')}</label>
          <label className="check"><input type="checkbox" checked={opts.decimalComma} onChange={(e) => setOpts({ ...opts, decimalComma: e.target.checked })} />{' '}{t('Virgola decimale (1.234,56)')}</label>
          <label className="check"><input type="checkbox" checked={opts.dmy} onChange={(e) => setOpts({ ...opts, dmy: e.target.checked })} />{' '}{t('Date gg/mm/aaaa')}</label>
          <label>{t('Altri valori NULL')}<input value={opts.nulls} placeholder={t('es. NULL, \\N, -')} onBlur={() => load()} onChange={(e) => setOpts({ ...opts, nulls: e.target.value })} /></label>
        </div>}
        {error && <div className="status error">{error}</div>}
        {grid && <div className="preview-grid"><ResultGrid columns={grid.columns} rows={grid.rows} /></div>}
        {pv && <p className="note">{pv.format.toUpperCase()} · {size(pv.size)} · {pv.columns.length}{' '}{t('colonne · anteprima di')}{' '}{pv.rows.length}{' '}{t('righe; i tipi sono dedotti dal campione.')}</p>}
      </>}
      {step === 2 && pv && <>
        <div className="row wrap">
          <label className="check"><input type="radio" checked={mode === 'new'} onChange={() => setMode('new')} />{' '}{t('Nuova tabella')}</label>
          <label className="check"><input type="radio" checked={mode === 'existing'} onChange={() => setMode('existing')} />{' '}{t('Tabella esistente')}</label>
          {mode === 'new'
            ? <><label className="grow">{t('Nome')}<input value={name} onChange={(e) => setName(e.target.value)} /></label>
              <label className="check"><input type="checkbox" checked={addId} onChange={(e) => setAddId(e.target.checked)} />{' '}{t('Aggiungi id AUTO_INCREMENT')}</label></>
            : <><label className="grow">{t('Tabella')}<select value={existing} onChange={(e) => setExisting(e.target.value)}><option value="">—</option>{tables.map((t) => <option key={t}>{t}</option>)}</select></label>
              <label>{t('Righe già presenti')}<select value={insertMode} onChange={(e) => setInsertMode(e.target.value as typeof insertMode)}>
                <option value="insert">{t('Errore se duplicate')}</option><option value="ignore">{t('Ignora duplicate (INSERT IGNORE)')}</option><option value="replace">{t('Sostituisci (REPLACE)')}</option>
              </select></label>
              <label className="check"><input type="checkbox" checked={truncate} onChange={(e) => setTruncate(e.target.checked)} />{' '}{t('Svuota prima')}</label></>}
        </div>
        {nameTaken && <div className="status error">{t('Esiste già una tabella')}{' '}{name}{t(': scegli «Tabella esistente» o un altro nome.')}</div>}
        <datalist id="mib-import-types">{['int', 'bigint', 'decimal(12,2)', 'double', 'varchar(255)', 'text', 'date', 'datetime', 'tinyint(1)', 'json'].map((t) => <option key={t} value={t} />)}</datalist>
        <div className="map-wrap">
          <table className="dtable">
            <thead><tr><th>{t('Colonna del file')}</th><th>{t('Esempio')}</th><th>{mode === 'new' ? t('Colonna nuova') : t('Colonna di destinazione')}</th>{mode === 'new' && <th>{t('Tipo')}</th>}</tr></thead>
            <tbody>
              {pv.columns.map((c, i) => (
                <tr key={i}>
                  <td>{c}</td>
                  <td className="muted">{String(pv.rows.find((r) => r[i] !== null && r[i] !== '')?.[i] ?? '').slice(0, 40)}</td>
                  <td>{mode === 'new'
                    ? <input value={map[i]?.target ?? ''} placeholder={t('(non importare)')} onChange={(e) => setMap(map.map((m, j) => (j === i ? { ...m, target: e.target.value } : m)))} />
                    : <select value={map[i]?.target ?? ''} onChange={(e) => setMap(map.map((m, j) => (j === i ? { ...m, target: e.target.value } : m)))}>
                      <option value="">{t('— non importare —')}</option>{(targetCols?.data ?? []).map((t) => <option key={t.name} value={t.name}>{t.name} ({t.type})</option>)}
                    </select>}</td>
                  {mode === 'new' && <td><input list="mib-import-types" value={map[i]?.type ?? ''} onChange={(e) => setMap(map.map((m, j) => (j === i ? { ...m, type: e.target.value } : m)))} /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {state.busy && <div className="status">{t('Importazione…')}{' '}{p.rows ? `${n(Number(p.rows))} righe` : ''}</div>}
        {state.error && <div className="status error">{state.error}</div>}
        {state.done !== undefined && <div className="status ok">{t('Importate')}{' '}{n(state.done)}{' '}{t('righe in')}{' '}{finalTable}.</div>}
      </>}
    </Modal>
  );
}

const SYSTEM_DBS = new Set(['information_schema', 'mysql', 'performance_schema', 'sys']);
const NEW_CONN = '\u0000new';

/**
 * Copy of one or more databases to other databases, on this server or another connection (dump + restore, one
 * database after the other). With a single database the tables can be chosen: `tables` preselects them (Copy tables…).
 */
export function CopyDialog({ connId, db, tables: only }: { connId: string; db: string | null; tables?: string[] }) {
  const [id] = useState(() => newId('task'));
  const p = useProgress(id);
  const conns = useStore((s) => s.conns);
  const dbEntry = useStore((s) => s.meta[metaKey.databases(connId)]) as MetaEntry<string[]> | undefined;
  const dbs = (dbEntry?.data ?? []).filter((x) => !SYSTEM_DBS.has(x.toLowerCase()));
  const [srcs, setSrcs] = useState<string[]>(db ? [db] : []);
  const one = srcs.length === 1 ? srcs[0] : null;
  const objects = useStore((s) => (one ? s.meta[metaKey.objects(connId, one)] : undefined)) as MetaEntry<DbObjects> | undefined;
  const srcOpen = useStore((s) => s.connState[connId]?.status === 'open');
  useEffect(() => { if (srcOpen) loadDatabases(connId); else useStore.getState().openConn(connId); }, [srcOpen]);
  useEffect(() => { if (one) useStore.getState().loadMeta(metaKey.objects(connId, one), () => api.meta.objects(connId, one)); }, [one]);
  const [tgtConn, setTgtConn] = useState(connId);
  const sameConn = tgtConn === connId;
  // «New connection…» in the target list: the connection saved by that dialog becomes the target
  const [known, setKnown] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!known) return;
    const added = conns.find((c) => !known.has(c.id) && (!c.engine || c.engine === 'mysql'));
    if (added) { setTgtConn(added.id); setKnown(null); }
  }, [conns]);
  const pickTarget = (value: string) => {
    if (value !== NEW_CONN) { setTgtConn(value); return; }
    setKnown(new Set(conns.map((c) => c.id)));
    useStore.getState().set({ connDialog: { def: {} } });
  };
  const [tgtDb, setTgtDb] = useState(db ? `${db}_${t('copia')}` : '');
  const [suffix, setSuffix] = useState(`_${t('copia')}`);
  // another server: the same names; this server: a copy beside the original
  useEffect(() => {
    setSuffix(sameConn ? `_${t('copia')}` : '');
    if (one) setTgtDb(sameConn ? `${one}_${t('copia')}` : one);
  }, [tgtConn, one]);
  const [o, setO] = useState({ structure: true, data: true, routines: true, stripDefiner: true, ifExists: (only ? 'merge' : 'fail') as 'fail' | 'replace' | 'merge' });
  const [limit, setLimit] = useState<number | null>(null);
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const tables = one ? objects?.data?.tables.map((x) => x.name) ?? [] : [];
  const [preselected, setPreselected] = useState(false);
  useEffect(() => {
    if (!only || preselected || !objects?.data) return;
    setSkip(new Set(tables.filter((x) => !only.includes(x))));
    setPreselected(true);
  }, [objects?.data]);
  const targets = one ? [{ src: one, tgt: tgtDb.trim() }] : srcs.map((x) => ({ src: x, tgt: `${x}${suffix.trim()}` }));
  const targetKey = targets.map((x) => x.tgt).join('\n');
  const [infos, setInfos] = useState<Record<string, { exists: boolean; tables: number }>>({});
  const [state, setState] = useState<{ busy?: boolean; done?: CopyResult[] }>({});
  const tgtOpen = useStore((s) => s.connState[tgtConn]?.status === 'open');
  useEffect(() => { if (!tgtOpen) useStore.getState().openConn(tgtConn); }, [tgtConn]);
  useEffect(() => {
    if (!tgtOpen || targets.some((x) => !x.tgt)) { setInfos({}); return; }
    const h = setTimeout(() => Promise.all(targets.map((x) => api.copy.target(tgtConn, x.tgt).then((r) => [x.tgt, r] as const).catch(() => null)))
      .then((list) => setInfos(Object.fromEntries(list.filter((x) => x !== null)))), 250);
    return () => clearTimeout(h);
  }, [tgtConn, targetKey, tgtOpen]);
  const existing = targets.filter((x) => infos[x.tgt]?.exists);
  const same = sameConn && targets.some((x) => x.src === x.tgt);
  const blocked = !targets.length || targets.some((x) => !x.tgt) || same || (existing.length > 0 && o.ifExists === 'fail') || (!o.structure && !o.data) || (!!one && tables.length > 0 && skip.size === tables.length);
  const pickDbs = (next: Set<string>) => { setSrcs(dbs.filter((x) => next.has(x))); setSkip(new Set()); };

  const run = async () => {
    const connName = conns.find((c) => c.id === tgtConn)?.name ?? '';
    if (existing.length && o.ifExists === 'replace') {
      const ask = existing.length === 1
        ? api.confirm(t('Sostituire il database {0}?', `${connName} › ${existing[0].tgt}`), t('Il database di destinazione ({0} tabelle) verrà eliminato e ricreato: i suoi dati andranno persi.', infos[existing[0].tgt].tables), [t('Sostituisci'), t('Annulla')])
        : api.confirm(t('Sostituire {0} database su {1}?', existing.length, connName), t('Questi database verranno eliminati e ricreati, i loro dati andranno persi: {0}', existing.map((x) => x.tgt).join(', ')), [t('Sostituisci'), t('Annulla')]);
      if ((await ask) !== 0) return;
    }
    setState({ busy: true });
    let done: CopyResult[];
    try {
      done = await api.copy.runMany(id, connId, targets, tgtConn, {
        ...o, limit: o.data && limit ? limit : undefined, tables: one && skip.size ? tables.filter((k) => !skip.has(k)) : undefined,
      });
    } catch (err) { done = targets.map((x) => ({ ...x, statements: 0, ms: 0, created: false, skipped: [], error: (err as Error).message })); }
    setState({ done });
    useStore.getState().dropMeta(`${tgtConn}/`);
    loadDatabases(tgtConn, true);
  };
  const phase = p.phase === 'dump' ? t('Lettura di {0}: tabella {1}/{2}{3}', p.db ?? '', p.done ?? 0, p.total ?? '?', p.table ? ` (${p.table})` : '')
    : p.phase === 'restore' ? t('Scrittura in {0}: {1}%', p.tgt ?? '', p.total ? Math.round((Number(p.bytes) / Number(p.total)) * 100) : 0)
    : p.phase === 'code' ? t('Viste e routine di {0}', p.tgt ?? '') + (Number(p.round) > 1 ? ` (${t('tentativo {0}', p.round)})` : '') : '';
  const failed = state.done?.filter((x) => x.error) ?? [];
  const skipped = state.done?.reduce((k, x) => k + x.skipped.length, 0) ?? 0;
  const secs = (ms: number) => (ms / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 });
  return (
    <Modal title={only && one ? t('Copia tabelle da {0}', one) : one ? t('Copia il database {0}', one) : t('Copia database')} busy={state.busy} medium buttons={<>
      <div className="spacer" />
      <button onClick={close} disabled={state.busy}>{state.done ? t('Chiudi') : t('Annulla')}</button>
      {!state.done && <button className="primary" disabled={state.busy || blocked} onClick={run}>{t('Copia')}</button>}
    </>}>
      <details open>
        <summary>{t('Database da copiare: {0} di {1}', srcs.length, dbs.length)}</summary>
        <div className="row pick-all">
          <button disabled={state.busy} onClick={() => pickDbs(new Set(dbs))}>{t('Tutti')}</button>
          <button disabled={state.busy} onClick={() => pickDbs(new Set())}>{t('Nessuno')}</button>
        </div>
        <div className="table-pick">
          {dbs.map((x) => (
            <label key={x} className="check"><input type="checkbox" disabled={state.busy} checked={srcs.includes(x)} onChange={(e) => { const s = new Set(srcs); if (e.target.checked) s.add(x); else s.delete(x); pickDbs(s); }} /> {x}</label>
          ))}
        </div>
      </details>
      <div className="row">
        <label className="grow">{t('Connessione di destinazione')}
          <select value={tgtConn} onChange={(e) => pickTarget(e.target.value)} disabled={state.busy}>
            {conns.filter((c) => !c.engine || c.engine === 'mysql').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value={NEW_CONN}>{t('+ Nuova connessione…')}</option>
          </select>
        </label>
        {one
          ? <label className="grow">{t('Database di destinazione')}<input value={tgtDb} onChange={(e) => setTgtDb(e.target.value)} disabled={state.busy} /></label>
          : <label className="grow" title={t('Vuoto = stesso nome dell\'origine')}>{t('Suffisso dei nomi di destinazione')}<input value={suffix} placeholder={t('(stesso nome)')} onChange={(e) => setSuffix(e.target.value)} disabled={state.busy} /></label>}
      </div>
      {!one && srcs.length > 1 && <p className="note">{t('Destinazione: {0}', targets.slice(0, 4).map((x) => x.tgt).join(', ') + (targets.length > 4 ? ', …' : ''))}</p>}
      {same && <div className="status error">{t('Origine e destinazione coincidono.')}</div>}
      {existing.length > 0 && <label><span className="warn-text">{existing.length === 1
        ? t('{0} esiste già ({1} tabelle).', existing[0].tgt, infos[existing[0].tgt].tables)
        : t('{0} database esistono già sulla destinazione: {1}', existing.length, existing.map((x) => x.tgt).join(', '))}</span>
        <select value={o.ifExists} onChange={(e) => setO({ ...o, ifExists: e.target.value as typeof o.ifExists })}>
          <option value="fail">{t('scegli cosa fare…')}</option>
          <option value="replace">{t('eliminalo e ricrealo')}</option>
          <option value="merge">{t('copia dentro (le tabelle omonime vengono sostituite)')}</option>
        </select>
      </label>}
      <div className="cols2">
        <label className="check"><input type="checkbox" checked={o.structure} onChange={(e) => setO({ ...o, structure: e.target.checked })} />{' '}{t('Struttura (CREATE TABLE)')}</label>
        <label className="check"><input type="checkbox" checked={o.data} onChange={(e) => setO({ ...o, data: e.target.checked })} />{' '}{t('Dati (INSERT)')}</label>
        <label className="check"><input type="checkbox" checked={o.routines} disabled={!o.structure} onChange={(e) => setO({ ...o, routines: e.target.checked })} />{' '}{t('Viste, routine, trigger, eventi')}</label>
        <label className="check" title={t('Necessario se l\'utente che ha creato gli oggetti non esiste sulla destinazione')}><input type="checkbox" checked={o.stripDefiner} onChange={(e) => setO({ ...o, stripDefiner: e.target.checked })} />{' '}{t('Rimuovi DEFINER (portabile)')}</label>
      </div>
      <div className="row">
        <label className="check" title={t('Copia di sviluppo: le chiavi esterne possono puntare a righe non copiate')}><input type="checkbox" checked={limit !== null} disabled={!o.data || state.busy} onChange={(e) => setLimit(e.target.checked ? 100 : null)} />{' '}{t('Solo le prime righe di ogni tabella:')}</label>
        <input type="number" min={1} style={{ width: '7em' }} value={limit ?? 100} disabled={limit === null || !o.data || state.busy} onChange={(e) => setLimit(Math.max(1, Math.floor(Number(e.target.value)) || 1))} />
      </div>
      {one && tables.length > 0 && (
        <details open={!!only}>
          <summary>{t('Tabelle (')}{tables.length - skip.size}{' '}{t('di')}{' '}{tables.length})</summary>
          <div className="row pick-all">
            <button disabled={state.busy} onClick={() => setSkip(new Set())}>{t('Tutte')}</button>
            <button disabled={state.busy} onClick={() => setSkip(new Set(tables))}>{t('Nessuna')}</button>
          </div>
          <div className="table-pick">
            {tables.map((x) => (
              <label key={x} className="check"><input type="checkbox" checked={!skip.has(x)} onChange={(e) => { const s = new Set(skip); if (e.target.checked) s.delete(x); else s.add(x); setSkip(s); }} /> {x}</label>
            ))}
          </div>
        </details>
      )}
      <p className="note">{t('La copia passa da un file temporaneo compresso (eliminato alla fine): struttura e dati vengono letti dall\'origine e scritti sulla destinazione, anche su un altro server.')}</p>
      {state.busy && <div className="status">{Number(p.n) > 1 ? `${t('Database {0} di {1}', p.i, p.n)} · ` : ''}{phase || t('Avvio…')}</div>}
      {state.done && state.done.length === 1 && (failed.length
        ? <div className="status error">{failed[0].error}</div>
        : <div className="status ok">{t('Copia completata: {0} istruzioni in {1} s.', n(state.done[0].statements), secs(state.done[0].ms))}</div>)}
      {state.done && state.done.length > 1 && <div className={`status ${failed.length ? 'error' : 'ok'}`}>{t('Copiati {0} database su {1}.', state.done.length - failed.length, state.done.length)}</div>}
      {state.done && (state.done.length > 1 || skipped > 0) && (
        <ul className="copy-report">
          {state.done.map((x) => (
            <li key={x.src} className={x.error ? 'error' : ''}>
              {x.src} → {x.tgt}: {x.error ?? t('{0} istruzioni in {1} s', n(x.statements), secs(x.ms))}
              {x.skipped.length > 0 && <details><summary className="warn-text">{tn(x.skipped.length, '{0} vista o routine non creata', '{0} viste o routine non create')}</summary>
                <ul>{x.skipped.map((k) => <li key={k.kind + k.name}><b>{k.kind} {k.name}</b>: {k.message}</li>)}</ul>
              </details>}
            </li>
          ))}
        </ul>
      )}
      {skipped > 0 && <p className="note">{t('Le viste e le routine non create leggono di solito database non copiati o non presenti sulla destinazione: copiali insieme e riprova con «copia dentro».')}</p>}
    </Modal>
  );
}

/** DROP DATABASE of one or more databases, after typing the confirmation word; one statement per database, outcome for each. */
export function DropDbDialog({ connId, db }: { connId: string; db: string | null }) {
  const conn = useStore((s) => s.conns.find((c) => c.id === connId));
  const dbEntry = useStore((s) => s.meta[metaKey.databases(connId)]) as MetaEntry<string[]> | undefined;
  const dbs = (dbEntry?.data ?? []).filter((x) => !SYSTEM_DBS.has(x.toLowerCase()));
  const [picked, setPicked] = useState<string[]>(db ? [db] : []);
  const [word, setWord] = useState('');
  const [state, setState] = useState<{ busy?: boolean; done?: { db: string; error?: string }[] }>({});
  useEffect(() => { loadDatabases(connId); }, []);
  const confirmWord = t('ELIMINA');
  const pick = (next: Set<string>) => setPicked(dbs.filter((x) => next.has(x)));
  const run = async () => {
    setState({ busy: true });
    const done: { db: string; error?: string }[] = [];
    for (const x of picked) {
      try { await api.ddl.run(connId, [`DROP DATABASE \`${x.replace(/`/g, '``')}\``]); done.push({ db: x }); } catch (err) { done.push({ db: x, error: (err as Error).message }); }
    }
    const s = useStore.getState();
    for (const x of picked) s.dropMeta(`${connId}/${x}/`);
    if (s.selectedDb?.connId === connId && picked.includes(s.selectedDb.db)) s.set({ selectedDb: null });
    loadDatabases(connId, true);
    setState({ done });
  };
  const failed = state.done?.filter((x) => x.error) ?? [];
  return (
    <Modal title={t('Elimina database su {0}', conn?.name ?? '')} busy={state.busy} medium buttons={<>
      <div className="spacer" />
      <button onClick={close} disabled={state.busy}>{state.done ? t('Chiudi') : t('Annulla')}</button>
      {!state.done && <button className="danger" disabled={state.busy || !picked.length || word.trim().toUpperCase() !== confirmWord} onClick={run}>{tn(picked.length, 'Elimina {0} database', 'Elimina {0} database')}</button>}
    </>}>
      <div className="row pick-all">
        <button disabled={state.busy || !!state.done} onClick={() => pick(new Set(dbs))}>{t('Tutti')}</button>
        <button disabled={state.busy || !!state.done} onClick={() => pick(new Set())}>{t('Nessuno')}</button>
      </div>
      <div className="table-pick">
        {dbs.map((x) => (
          <label key={x} className="check"><input type="checkbox" disabled={state.busy || !!state.done} checked={picked.includes(x)} onChange={(e) => { const s = new Set(picked); if (e.target.checked) s.add(x); else s.delete(x); pick(s); }} /> {x}</label>
        ))}
      </div>
      {!state.done && <>
        <div className="status error">{t('I database selezionati, con tutte le tabelle, i dati, le viste e le routine, verranno eliminati definitivamente da {0}. L\'operazione non si può annullare.', `${conn?.name ?? ''} (${conn?.host ?? ''})`)}</div>
        <label>{t('Per confermare scrivi {0}', confirmWord)}<input value={word} autoFocus onChange={(e) => setWord(e.target.value)} disabled={state.busy} /></label>
      </>}
      {state.done && <div className={`status ${failed.length ? 'error' : 'ok'}`}>{t('Eliminati {0} database su {1}.', state.done.length - failed.length, state.done.length)}</div>}
      {failed.length > 0 && <ul className="copy-report">{failed.map((x) => <li key={x.db} className="error">{x.db}: {x.error}</li>)}</ul>}
    </Modal>
  );
}

const refreshAfterMove = (connId: string, dbs: string[]) => {
  const s = useStore.getState();
  for (const x of dbs) s.dropMeta(`${connId}/${x}/`);
  loadDatabases(connId, true);
};

/** Rename of a database (MariaDB/MySQL have no RENAME DATABASE): tables move, views/routines/events are re-created. */
export function RenameDbDialog({ connId, db }: { connId: string; db: string }) {
  const conn = useStore((s) => s.conns.find((c) => c.id === connId));
  const [id] = useState(() => newId('task'));
  const p = useProgress(id);
  const [name, setName] = useState(db);
  const [state, setState] = useState<{ busy?: boolean; error?: string; done?: Awaited<ReturnType<typeof api.move.rename>> }>({});
  const valid = name.trim() !== '' && name !== db && /^[^/\\.]{1,64}$/.test(name) && !/\s$/.test(name);
  const run = async () => {
    setState({ busy: true });
    try {
      const done = await api.move.rename(id, connId, db, name);
      const s = useStore.getState();
      refreshAfterMove(connId, [db, name]);
      if (s.selectedDb?.connId === connId && s.selectedDb.db === db) s.set({ selectedDb: done.dropped ? { connId, db: name } : s.selectedDb });
      if (done.dropped) for (const d of s.docs.filter((x) => x.connId === connId && x.db === db)) await setDocTarget(d.id, connId, name);
      setState({ done });
    } catch (err) {
      refreshAfterMove(connId, [db, name]);
      setState({ error: (err as Error).message });
    }
  };
  const phase = { create: t('Creo il nuovo database…'), tables: t('Sposto le tabelle…'), code: t('Ricreo viste, routine ed eventi…'), drop: t('Elimino il vecchio database…') }[String(p.phase)];
  return (
    <Modal title={t('Rinomina database su {0}', conn?.name ?? '')} busy={state.busy} medium buttons={<>
      <div className="spacer" />
      <button onClick={close} disabled={state.busy}>{state.done ? t('Chiudi') : t('Annulla')}</button>
      {!state.done && <button className="primary" disabled={state.busy || !valid} onClick={run}>{t('Rinomina')}</button>}
    </>}>
      {!state.done && <>
        <label>{t('Nuovo nome di «{0}»', db)}<input value={name} autoFocus onChange={(e) => setName(e.target.value)} disabled={state.busy} /></label>
        <p className="note">{t('Le tabelle e i dati non vengono copiati: passano al nuovo database con RENAME TABLE (istantaneo, atomico). Viste, routine ed eventi vengono ricreati; i permessi assegnati al database, le connessioni aperte su di esso e il codice che lo nomina (applicazioni, viste di altri database) vanno aggiornati a mano.')}</p>
      </>}
      {state.busy && <div className="status">{phase ?? t('Attendere…')}</div>}
      {state.error && <div className="status error">{state.error}</div>}
      {state.done && <div className={`status ${state.done.dropped ? 'ok' : 'error'}`}>
        {state.done.dropped
          ? t('Database rinominato in «{0}»: {1} tabelle spostate.', name, state.done.tables)
          : t('Tabelle spostate in «{0}», ma {1} oggetti non sono stati ricreati: «{2}» è stato lasciato com\'è con le viste e le routine rimaste.', name, state.done.skipped.length, db)}
      </div>}
      {state.done && state.done.skipped.length > 0 && <ul className="copy-report">{state.done.skipped.map((x, i) => <li key={i} className="error">{x.sql} — {x.message}</li>)}</ul>}
    </Modal>
  );
}

/** Moves tables to another database of the same server with one RENAME TABLE. */
export function MoveTablesDialog({ connId, db, tables }: { connId: string; db: string; tables: string[] }) {
  const conn = useStore((s) => s.conns.find((c) => c.id === connId));
  const dbEntry = useStore((s) => s.meta[metaKey.databases(connId)]) as MetaEntry<string[]> | undefined;
  const dbs = (dbEntry?.data ?? []).filter((x) => x !== db && !SYSTEM_DBS.has(x.toLowerCase()));
  const [tgt, setTgt] = useState('');
  const [state, setState] = useState<{ busy?: boolean; error?: string; moved?: number }>({});
  useEffect(() => { loadDatabases(connId); }, []);
  const run = async () => {
    setState({ busy: true });
    try {
      const r = await api.move.tables(connId, db, tables, tgt);
      refreshAfterMove(connId, [db, tgt]);
      setState({ moved: r.moved });
    } catch (err) {
      refreshAfterMove(connId, [db, tgt]);
      setState({ error: (err as Error).message });
    }
  };
  return (
    <Modal title={t('Sposta tabelle da «{0}» su {1}', db, conn?.name ?? '')} busy={state.busy} medium buttons={<>
      <div className="spacer" />
      <button onClick={close} disabled={state.busy}>{state.moved !== undefined ? t('Chiudi') : t('Annulla')}</button>
      {state.moved === undefined && <button className="primary" disabled={state.busy || !tgt} onClick={run}>{tn(tables.length, 'Sposta {0} tabella', 'Sposta {0} tabelle')}</button>}
    </>}>
      {state.moved === undefined && <>
        <label>{t('Database di destinazione')}
          <select value={tgt} onChange={(e) => setTgt(e.target.value)} disabled={state.busy}>
            <option value="">{t('— scegli —')}</option>
            {dbs.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <div className="table-pick">{tables.map((x) => <div key={x}>{x}</div>)}</div>
        <p className="note">{t('Le tabelle passano al database di destinazione senza copiare i dati (RENAME TABLE, atomico); i trigger le seguono. Viste e routine che le nominano non vengono modificate.')}</p>
      </>}
      {state.error && <div className="status error">{state.error}</div>}
      {state.moved !== undefined && <div className="status ok">{state.moved === 1 ? t('{0} tabella spostata in «{1}».', 1, tgt) : t('{0} tabelle spostate in «{1}».', state.moved, tgt)}</div>}
    </Modal>
  );
}
