import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { api } from '../api';
import { t as tr, locale } from '../i18n';
import { openDbTool, closeDoc, dropObject, insertText, newDoc, openCompare, openMaint, openNewObject, openObject, openServerTool, openDesigner, openEr, openQueryBuilder, qi, qid, qtable, refreshExplorer, runDoc, selectTop, showDdl } from '../actions';
import { isSsas, isTds, loadDatabases, metaKey, useStore, type DepsTarget, type MetaEntry } from '../store';
import type { ColumnInfo, ConnDef, CubeModel, DbObjects, EditableKind, ForeignKeyInfo, IndexInfo, ObjectKind } from '../types';
import { openMenu, type MenuItem } from './ContextMenu';
import Icon from './Icon';

const Tree = createContext<{ open: Set<string>; toggle: (k: string, v?: boolean) => void; filter: string }>({ open: new Set(), toggle: () => {}, filter: '' });
// database a node belongs to: clicking any node under it makes it the target of the visual tools
const Scope = createContext<{ connId: string; db: string } | null>(null);

interface NodeProps {
  id: string;
  label: ReactNode;
  icon: string;
  depth: number;
  hint?: string;
  title?: string;
  leaf?: boolean;
  onExpand?: () => void;
  onDouble?: () => void;
  menu?: MenuItem[];
  drag?: string;
  dim?: boolean;
  children?: () => ReactNode;
}

const deps = (d: DepsTarget) => useStore.getState().set({ depsDialog: d });

function Node({ id, label, icon, depth, hint, title, leaf, onExpand, onDouble, menu, drag, dim, children }: NodeProps) {
  const { open, toggle } = useContext(Tree);
  const scope = useContext(Scope);
  const selected = useStore((s) => s.selectedNode === id);
  const isOpen = !leaf && open.has(id);
  const select = () => useStore.getState().set({ selectedNode: id, ...(scope ? { selectedDb: scope, selectedConn: scope.connId } : {}) });
  const flip = () => {
    select();
    if (leaf) return;
    if (!isOpen) onExpand?.();
    toggle(id);
  };
  return (
    <>
      <div className={`node${dim ? ' dim' : ''}${selected ? ' sel' : ''}`} style={{ paddingLeft: 4 + depth * 14 }} title={title}
        onClick={flip}
        onDoubleClick={(e) => { if (onDouble) { e.stopPropagation(); onDouble(); } }}
        onContextMenu={menu ? (e) => { select(); openMenu(e, menu); } : undefined}
        draggable={!!drag}
        onDragStart={drag ? (e) => e.dataTransfer.setData('text/plain', drag) : undefined}>
        <span className={`twisty${leaf ? ' leaf' : ''}`}>{leaf ? '' : isOpen ? '▾' : '▸'}</span>
        <Icon name={icon} />
        <span className="label">{label}</span>
        {hint && <span className="hint">{hint}</span>}
      </div>
      {isOpen && children?.()}
    </>
  );
}

function Status({ entry, depth, empty }: { entry?: MetaEntry; depth: number; empty?: boolean }) {
  const pad = { paddingLeft: 22 + depth * 14 };
  if (!entry || entry.loading) return <div className="node info" style={pad}>{tr('Caricamento…')}</div>;
  if (entry.error) return <div className="node info error" style={pad} title={entry.error}>{entry.error}</div>;
  if (empty) return <div className="node info" style={pad}>{tr('(vuoto)')}</div>;
  return null;
}

const copy = (s: string) => navigator.clipboard.writeText(s);
const props = (connId: string, db: string, kind: ObjectKind, name: string) => useStore.getState().set({ propsDialog: { connId, db, kind, name } });

/** The object an Explorer node id names (`conn/db/folder/name`), for the Properties button. */
function objectOf(id: string | null) {
  const m = id ? /^([^/]+)\/([^/]+)\/(tables|views|procedures|functions|triggers|events)\/(.+)$/.exec(id) : null;
  const F = m && FOLDERS.find((x) => x.key === m[3]);
  return m && F ? { connId: m[1], db: m[2], kind: F.kind, name: m[4] } : null;
}

/** DROP / TRUNCATE after confirmation; designer tabs on a dropped table are closed. */
async function destroy(c: string, db: string, table: string, how: 'drop' | 'truncate') {
  const drop = how === 'drop';
  const ok = await api.confirm(drop ? tr('Eliminare la tabella {0}.{1}?', db, table) : tr('Svuotare la tabella {0}.{1}?', db, table),
    drop ? tr('La tabella e tutti i suoi dati verranno eliminati definitivamente.') : tr('Tutte le righe verranno eliminate definitivamente (TRUNCATE).'), [drop ? tr('Elimina') : tr('Svuota'), tr('Annulla')]);
  if (ok !== 0) return;
  try {
    await api.ddl.run(c, [`${drop ? 'DROP' : 'TRUNCATE'} TABLE ${qi(db)}.${qi(table)}`]);
  } catch (err) {
    await api.confirm(tr('Operazione non riuscita'), (err as Error).message, ['OK']);
    return;
  }
  useStore.getState().dropMeta(`${c}/${db}/`);
  if (drop) {
    for (const d of useStore.getState().docs) if (d.kind === 'table' && d.connId === c && d.db === db && d.design?.table === table) { useStore.getState().updateDoc(d.id, { dirty: false }); await closeDoc(d.id); }
  }
}

function TableChildren({ c, db, t, depth, view }: { c: string; db: string; t: string; depth: number; view: boolean }) {
  const meta = useStore((s) => s.meta);
  const cols = meta[metaKey.columns(c, db, t)] as MetaEntry<ColumnInfo[]> | undefined;
  const idx = meta[metaKey.indexes(c, db, t)] as MetaEntry<IndexInfo[]> | undefined;
  const fks = meta[metaKey.foreignKeys(c, db, t)] as MetaEntry<ForeignKeyInfo[]> | undefined;
  const load = useStore((s) => s.loadMeta);
  const base = `${c}/${db}/t/${t}`;
  return (
    <>
      <Node id={`${base}/cols`} label={tr('Colonne')} icon="folder" depth={depth} onExpand={() => load(metaKey.columns(c, db, t), () => api.meta.columns(c, db, t))}>
        {() => cols?.data ? cols.data.map((col) => (
          <Node key={col.name} id={`${base}/c/${col.name}`} leaf depth={depth + 1} icon={col.key === 'PRI' ? 'key' : 'column'}
            label={col.name} hint={`${col.type}${col.nullable ? '' : ' NOT NULL'}`}
            title={[col.extra, col.def !== null ? `DEFAULT ${col.def}` : '', col.comment].filter(Boolean).join('\n') || undefined}
            drag={qid(c, col.name)} onDouble={() => insertText(qid(c, col.name))}
            menu={[{ label: 'Copia nome', action: () => copy(col.name) }, { label: 'Inserisci nell\'editor', action: () => insertText(qid(c, col.name)) },
              ...(isTds(c) ? [] : ['sep' as const,
                { label: tr('Dipendenze…'), action: () => deps({ connId: c, db, kind: view ? 'view' : 'table', name: t, column: col.name, mode: 'deps' }) },
                ...(view ? [] : [{ label: tr('Rinomina colonna…'), action: () => deps({ connId: c, db, kind: 'table', name: t, column: col.name, mode: 'rename' }) }])])]} />
        )) : <Status entry={cols} depth={depth + 1} />}
      </Node>
      {!view && !isTds(c) && <>
        <Node id={`${base}/idx`} label={tr('Indici')} icon="folder" depth={depth} onExpand={() => load(metaKey.indexes(c, db, t), () => api.meta.indexes(c, db, t))}>
          {() => idx?.data ? (idx.data.length ? idx.data.map((ix) => (
            <Node key={ix.name} id={`${base}/i/${ix.name}`} leaf depth={depth + 1} icon={ix.primary ? 'key' : 'index'} label={ix.name}
              hint={`${ix.unique && !ix.primary ? 'UNIQUE ' : ''}(${ix.columns.join(', ')})`} menu={[{ label: 'Copia nome', action: () => copy(ix.name) }]} />
          )) : <Status entry={idx} depth={depth + 1} empty />) : <Status entry={idx} depth={depth + 1} />}
        </Node>
        <Node id={`${base}/fk`} label={tr('Chiavi esterne')} icon="folder" depth={depth} onExpand={() => load(metaKey.foreignKeys(c, db, t), () => api.meta.foreignKeys(c, db, t))}>
          {() => fks?.data ? (fks.data.length ? fks.data.map((fk) => (
            <Node key={fk.name} id={`${base}/f/${fk.name}`} leaf depth={depth + 1} icon="fk" label={fk.name}
              hint={`(${fk.columns.join(', ')}) → ${fk.refDb !== db ? fk.refDb + '.' : ''}${fk.refTable}(${fk.refColumns.join(', ')})`}
              title={`ON DELETE ${fk.onDelete}\nON UPDATE ${fk.onUpdate}`}
              menu={[{ label: 'Copia nome', action: () => copy(fk.name) }, { label: `Seleziona da ${fk.refTable}`, action: () => selectTop(c, fk.refDb, fk.refTable) }]} />
          )) : <Status entry={fks} depth={depth + 1} empty />) : <Status entry={fks} depth={depth + 1} />}
        </Node>
      </>}
    </>
  );
}

const FOLDERS: { key: keyof DbObjects; label: string; icon: string; kind: ObjectKind; add: string }[] = [
  { key: 'tables', label: tr('Tabelle'), icon: 'table', kind: 'table', add: tr('Nuova tabella…') },
  { key: 'views', label: tr('Viste'), icon: 'view', kind: 'view', add: tr('Nuova vista…') },
  { key: 'procedures', label: tr('Procedure'), icon: 'procedure', kind: 'procedure', add: tr('Nuova procedura…') },
  { key: 'functions', label: tr('Funzioni'), icon: 'function', kind: 'function', add: tr('Nuova funzione…') },
  { key: 'triggers', label: 'Trigger', icon: 'trigger', kind: 'trigger', add: tr('Nuovo trigger…') },
  { key: 'events', label: tr('Eventi'), icon: 'event', kind: 'event', add: tr('Nuovo evento…') },
];

/**
 * Folder of a Microsoft Fabric / SQL Server database: objects named schema.object, read-only actions
 * (select, count, export, definition). Editing tools are MariaDB/MySQL only.
 */
// "group by schema" preference of Fabric/SQL Server folders, shared by every folder
const GROUP_KEY = 'mibsql.groupBySchema';
const groupListeners = new Set<() => void>();
const readGroup = () => { try { return localStorage.getItem(GROUP_KEY) !== '0'; } catch { return true; } };
const setGroup = (v: boolean) => { try { localStorage.setItem(GROUP_KEY, v ? '1' : '0'); } catch { /* storage unavailable */ } groupListeners.forEach((l) => l()); };
const useGroup = () => useSyncExternalStore((l) => { groupListeners.add(l); return () => { groupListeners.delete(l); }; }, readGroup);

const schemaOf = (name: string) => { const i = name.indexOf('.'); return i > 0 ? name.slice(0, i) : ''; };

function TdsFolder({ c, db, depth, F, items, entry }: { c: string; db: string; depth: number; F: (typeof FOLDERS)[number]; items: { name: string }[]; entry: MetaEntry<DbObjects> }) {
  const grouped = useGroup();
  const schemas = new Map<string, { name: string }[]>();
  for (const o of items) {
    const k = schemaOf(o.name);
    if (!schemas.has(k)) schemas.set(k, []);
    schemas.get(k)!.push(o);
  }
  const groups = [...schemas.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const useGroups = grouped && groups.length > 1;

  const renderItem = (o: { name: string }, d: number) => {
    const qn = qtable(c, db, o.name);
    const id = `${c}/${db}/${F.key}/${o.name}`;
    const label = useGroups && schemaOf(o.name) ? o.name.slice(o.name.indexOf('.') + 1) : o.name;
    const common: MenuItem[] = [
      { label: tr('Proprietà…'), action: () => props(c, db, F.kind, o.name) },
      { label: F.kind === 'table' ? tr('Mostra struttura (CREATE TABLE)') : tr('Mostra definizione'), action: () => showDdl(c, db, F.kind, o.name) },
      { label: tr('Copia nome'), action: () => copy(o.name) },
      { label: tr('Inserisci nell\'editor'), action: () => insertText(qn) },
    ];
    if (F.kind === 'table' || F.kind === 'view') {
      return (
        <Node key={o.name} id={id} label={label} icon={F.icon} depth={d} drag={qn} title={o.name} onDouble={() => selectTop(c, db, o.name)}
          menu={[
            { label: tr('Seleziona prime 1000 righe'), action: () => selectTop(c, db, o.name) },
            { label: tr('Conta righe'), action: () => runDoc('all', newDoc({ connId: c, db, sql: `SELECT COUNT_BIG(*) AS righe FROM ${qn};\n` }).id) },
            { label: tr('Esporta dati…'), action: () => useStore.getState().set({ exportDialog: { name: o.name, table: o.name, db, query: { connId: c, db, sql: `SELECT * FROM ${qn}` } } }) },
            'sep', ...common,
          ]}>
          {() => <TableChildren c={c} db={db} t={o.name} depth={d + 1} view={F.kind === 'view'} />}
        </Node>
      );
    }
    return <Node key={o.name} id={id} leaf label={label} icon={F.icon} depth={d} drag={qn}
      title={tr('Doppio clic: mostra la definizione')} onDouble={() => showDdl(c, db, F.kind, o.name)}
      menu={[...(F.kind === 'procedure' ? [{ label: tr('Genera EXEC'), action: () => newDoc({ connId: c, db, sql: `EXEC ${qn};\n` }) }, 'sep' as const] : []), ...common]} />;
  };

  const folderMenu: MenuItem[] = [{ label: grouped ? tr('Mostra elenco unico') : tr('Raggruppa per schema'), action: () => setGroup(!grouped) }];
  return (
    <Node id={`${c}/${db}/${F.key}`} label={F.label} icon="folder" depth={depth} hint={String(items.length)} menu={folderMenu}>
      {() => !items.length ? <Status entry={entry} depth={depth + 1} empty />
        : useGroups ? groups.map(([schema, list]) => (
          <Node key={schema} id={`${c}/${db}/${F.key}//${schema}`} label={schema || tr('(senza schema)')} icon="folder" depth={depth + 1} hint={String(list.length)} menu={folderMenu}>
            {() => list.map((o) => renderItem(o, depth + 2))}
          </Node>
        ))
        : items.map((o) => renderItem(o, depth + 1))}
    </Node>
  );
}

const bracket = (s: string) => `[${s.replace(/]/g, ']]')}]`;
const cubeQuery = (c: string, db: string, cube: string) => newDoc({ connId: c, db, sql: `SELECT\n  [Measures].DefaultMember ON COLUMNS\nFROM ${bracket(cube)}\n` });

/** One name of a cube (measure, hierarchy, level): double click or drag puts its unique name in the editor. */
function CubeLeaf({ id, label, icon, depth, unique, children }: { id: string; label: string; icon: string; depth: number; unique: string; children?: () => ReactNode }) {
  return <Node id={id} leaf={!children} label={label} icon={icon} depth={depth} drag={unique} title={unique} onDouble={children ? undefined : () => insertText(unique)}
    menu={[{ label: tr('Inserisci nell\'editor'), action: () => insertText(unique) }, { label: tr('Copia nome'), action: () => copy(unique) }]}>{children}</Node>;
}

/** Measures by measure group, dimensions → hierarchies (user hierarchies first) → levels, loaded on first expand. */
function CubeChildren({ c, db, cube, depth }: { c: string; db: string; cube: string; depth: number }) {
  const key = `${c}/${db}/cube/${cube}`;
  const entry = useStore((s) => s.meta[key]) as MetaEntry<CubeModel> | undefined;
  useEffect(() => { useStore.getState().loadMeta(key, () => api.ssas.cube(c, db, cube)); }, [key]);
  if (!entry?.data) return <Status entry={entry} depth={depth} />;
  const { measures, dimensions } = entry.data;
  const groups = new Map<string, CubeModel['measures']>();
  for (const m of measures) groups.set(m.group, [...(groups.get(m.group) ?? []), m]);
  const measure = (m: CubeModel['measures'][number], d: number) => <CubeLeaf key={m.unique} id={`${key}/m/${m.unique}`} label={m.name} icon="chart" depth={d} unique={m.unique} />;
  return (
    <>
      <Node id={`${key}/m`} label={tr('Misure')} icon="folder" depth={depth} hint={String(measures.length)}>
        {() => [...groups].map(([g, list]) => (g
          ? <Node key={g} id={`${key}/m/${g}`} label={g} icon="folder" depth={depth + 1} hint={String(list.length)}>{() => list.map((m) => measure(m, depth + 2))}</Node>
          : list.map((m) => measure(m, depth + 1))))}
      </Node>
      <Node id={`${key}/d`} label={tr('Dimensioni')} icon="folder" depth={depth} hint={String(dimensions.length)}>
        {() => dimensions.map((d) => (
          <CubeLeaf key={d.unique} id={`${key}/d/${d.unique}`} label={d.name} icon="folder" depth={depth + 1} unique={d.unique}>
            {() => d.hierarchies.map((h) => (
              <CubeLeaf key={h.unique} id={`${key}/h/${h.unique}`} label={h.name} icon={h.user ? 'er' : 'column'} depth={depth + 2} unique={h.unique}>
                {() => h.levels.map((l) => <CubeLeaf key={l.unique} id={`${key}/l/${l.unique}`} label={l.name} icon="grid" depth={depth + 3} unique={`${l.unique}.MEMBERS`} />)}
              </CubeLeaf>
            ))}
          </CubeLeaf>
        ))}
      </Node>
    </>
  );
}

/** Analysis Services catalog: its cubes, each one opening into measures and dimensions. */
function CubeList({ c, db, depth, items, entry }: { c: string; db: string; depth: number; items: DbObjects['tables']; entry: MetaEntry<DbObjects> }) {
  return (
    <Node id={`${c}/${db}/cubes`} label={tr('Cubi')} icon="folder" depth={depth} hint={String(items.length)}>
      {() => items.length ? items.map((o) => (
        <Node key={o.name} id={`${c}/${db}/cubes/${o.name}`} label={o.name} icon="pivot" depth={depth + 1} title={o.comment || undefined} drag={bracket(o.name)}
          onDouble={() => cubeQuery(c, db, o.name)}
          menu={[
            { label: tr('Nuova query MDX'), action: () => cubeQuery(c, db, o.name) },
            { label: tr('Inserisci nell\'editor'), action: () => insertText(bracket(o.name)) },
            { label: tr('Copia nome'), action: () => copy(o.name) },
            'sep',
            { label: tr('Proprietà…'), action: () => props(c, db, 'table', o.name) },
          ]}>
          {() => <CubeChildren c={c} db={db} cube={o.name} depth={depth + 2} />}
        </Node>
      )) : <Status entry={entry} depth={depth + 1} empty />}
    </Node>
  );
}

function DbChildren({ c, db, depth }: { c: string; db: string; depth: number }) {
  const entry = useStore((s) => s.meta[metaKey.objects(c, db)]) as MetaEntry<DbObjects> | undefined;
  const { filter } = useContext(Tree);
  if (!entry?.data) return <Status entry={entry} depth={depth} />;
  const f = filter.toLowerCase();
  const tds = isTds(c);
  if (isSsas(c)) return <CubeList c={c} db={db} depth={depth} items={entry.data.tables.filter((o) => !f || o.name.toLowerCase().includes(f))} entry={entry} />;
  return (
    <>
      {FOLDERS.filter((F) => !tds || !['triggers', 'events'].includes(F.key)).map((F) => {
        if (tds) return <TdsFolder key={F.key} c={c} db={db} depth={depth} F={F} items={(entry.data![F.key] as { name: string }[]).filter((o) => !f || o.name.toLowerCase().includes(f))} entry={entry} />;
        const items = (entry.data![F.key] as { name: string }[]).filter((o) => !f || o.name.toLowerCase().includes(f));
        return (
          <Node key={F.key} id={`${c}/${db}/${F.key}`} label={F.label} icon="folder" depth={depth} hint={String(items.length)}
            menu={[{ label: F.add, action: () => (F.kind === 'table' ? openDesigner(c, db, null) : openNewObject(c, db, F.kind as EditableKind)) },
              ...(F.kind === 'table' ? [{ label: 'Manutenzione tabelle…', action: () => openMaint(c, db) },
                { label: tr('Copia tabelle…'), action: () => useStore.getState().set({ task: { kind: 'copy', connId: c, db, tables: items.map((x) => x.name) } }) },
                { label: tr('Sposta tabelle in un altro database…'), action: () => useStore.getState().set({ task: { kind: 'move', connId: c, db, tables: items.map((x) => x.name) } }), disabled: !items.length }] : [])]}>
            {() => items.length ? items.map((o) => {
              const qn = `${qi(db)}.${qi(o.name)}`;
              const common: MenuItem[] = [
                { label: tr('Proprietà…'), action: () => props(c, db, F.kind, o.name) },
                { label: tr('Mostra DDL'), action: () => showDdl(c, db, F.kind, o.name) },
                { label: tr('Copia nome'), action: () => copy(o.name) },
                { label: tr('Inserisci nell\'editor'), action: () => insertText(qn) },
              ];
              const id = `${c}/${db}/${F.key}/${o.name}`;
              if (F.kind === 'table' || F.kind === 'view') {
                const t = o as DbObjects['tables'][number];
                return (
                  <Node key={o.name} id={id} label={o.name} icon={F.icon} depth={depth + 1} drag={qn}
                    hint={t.rows !== null && t.rows !== undefined ? `~${t.rows.toLocaleString(locale())}` : undefined}
                    title={t.comment || undefined}
                    onDouble={() => selectTop(c, db, o.name)}
                    menu={[
                      { label: F.kind === 'table' ? 'Modifica dati (prime 1000 righe)' : 'Seleziona prime 1000 righe', action: () => selectTop(c, db, o.name) },
                      { label: 'Esporta dati…', action: () => useStore.getState().set({ exportDialog: { name: o.name, table: o.name, db, query: { connId: c, db, sql: `SELECT * FROM ${qn}` } } }) },
                      { label: 'Conta righe', action: () => runDoc('all', newDoc({ connId: c, db, sql: `SELECT COUNT(*) FROM ${qn};\n` }).id) },
                      ...(F.kind === 'table' ? [
                        { label: 'Modifica tabella…', action: () => openDesigner(c, db, o.name) },
                        { label: 'Importa dati…', action: () => useStore.getState().set({ task: { kind: 'import', connId: c, db, table: o.name } }) },
                        { label: tr('Copia tabelle…'), action: () => useStore.getState().set({ task: { kind: 'copy', connId: c, db, tables: [o.name] } }) },
                        { label: tr('Sposta in un altro database…'), action: () => useStore.getState().set({ task: { kind: 'move', connId: c, db, tables: [o.name] } }) },
                        { label: 'Manutenzione…', action: () => openMaint(c, db, [o.name]) },
                        { label: 'Nuovo trigger…', action: () => openNewObject(c, db, 'trigger', o.name) },
                        'sep' as const,
                        { label: tr('Dipendenze…'), action: () => deps({ connId: c, db, kind: 'table', name: o.name, mode: 'deps' }) },
                        { label: tr('Rinomina…'), action: () => deps({ connId: c, db, kind: 'table', name: o.name, mode: 'rename' }) },
                        'sep' as const,
                        { label: 'Svuota tabella…', danger: true, action: () => destroy(c, db, o.name, 'truncate') },
                        { label: 'Elimina tabella…', danger: true, action: () => destroy(c, db, o.name, 'drop') },
                      ] : [
                        { label: 'Modifica vista…', action: () => openObject(c, db, 'view', o.name) },
                        { label: tr('Dipendenze…'), action: () => deps({ connId: c, db, kind: 'view', name: o.name, mode: 'deps' }) },
                        { label: tr('Rinomina…'), action: () => deps({ connId: c, db, kind: 'view', name: o.name, mode: 'rename' }) },
                        { label: 'Elimina vista…', danger: true, action: () => dropObject(c, db, 'view', o.name) },
                      ]),
                      'sep', ...common,
                    ]}>
                    {() => <TableChildren c={c} db={db} t={o.name} depth={depth + 2} view={F.kind === 'view'} />}
                  </Node>
                );
              }
              const kind = F.kind as EditableKind;
              const routine = kind === 'procedure' || kind === 'function';
              const extra: MenuItem[] = [
                { label: tr('Modifica…'), action: () => openObject(c, db, kind, o.name) },
                ...(routine ? [{ label: tr('Esegui con parametri…'), action: () => useStore.getState().set({ callDialog: { connId: c, db, kind, name: o.name } }) }] : []),
                ...(kind === 'procedure' ? [{ label: tr('Genera CALL'), action: () => newDoc({ connId: c, db, sql: `CALL ${qn}();\n` }) }] : []),
                ...(routine ? [{ label: tr('Dipendenze…'), action: () => deps({ connId: c, db, kind: kind as 'procedure' | 'function', name: o.name, mode: 'deps' }) }] : []),
                { label: tr('Elimina…'), danger: true, action: () => dropObject(c, db, kind, o.name) },
                'sep',
              ];
              const hint = F.kind === 'trigger' ? `${(o as DbObjects['triggers'][number]).timing} ${(o as DbObjects['triggers'][number]).event} ${(o as DbObjects['triggers'][number]).table}`
                : F.kind === 'event' ? (o as DbObjects['events'][number]).status : undefined;
              return <Node key={o.name} id={id} leaf label={o.name} icon={F.icon} depth={depth + 1} hint={hint} drag={qn}
                title={tr('Doppio clic: apri nell\'editor per modificarlo')}
                onDouble={() => openObject(c, db, kind, o.name)} menu={[...extra, ...common]} />;
            }) : <Status entry={entry} depth={depth + 1} empty />}
          </Node>
        );
      })}
    </>
  );
}

const SYSTEM_DBS = new Set(['information_schema', 'mysql', 'performance_schema', 'sys']);

function ConnNode({ conn }: { conn: ConnDef }) {
  const s = useStore();
  const state = s.connState[conn.id]?.status ?? 'closed';
  const dbs = s.meta[metaKey.databases(conn.id)] as MetaEntry<string[]> | undefined;
  const { toggle } = useContext(Tree);
  const load = s.loadMeta;

  const connect = async () => {
    s.set({ selectedConn: conn.id });
    if (state !== 'open' && !(await s.openConn(conn.id))) return false;
    loadDatabases(conn.id);
    return true;
  };
  const expandDb = (db: string) => load(metaKey.objects(conn.id, db), () => api.meta.objects(conn.id, db));
  const disconnect = () => { s.closeConn(conn.id); toggle(conn.id, false); };
  const remove = async () => {
    if ((await api.confirm(tr('Eliminare la connessione «{0}»?', conn.name), tr('La password salvata verrà rimossa dal portachiavi.'), [tr('Elimina'), tr('Annulla')])) !== 0) return;
    await api.conn.remove(conn.id);
    await s.loadConns();
  };
  const tds = conn.engine === 'mssql' || conn.engine === 'ssas';
  const menu: MenuItem[] = tds ? [
    state === 'open' ? { label: tr('Disconnetti'), action: disconnect } : { label: tr('Connetti'), action: () => { connect().then((ok) => ok && toggle(conn.id, true)); } },
    { label: tr('Nuovo SQL'), action: () => newDoc({ connId: conn.id, db: conn.database || null }) },
    { label: tr('Aggiorna'), action: () => { refreshExplorer(conn.id); if (state === 'open') loadDatabases(conn.id, true); }, disabled: state !== 'open' },
    'sep',
    { label: tr('Modifica connessione…'), action: () => s.set({ connDialog: { def: conn } }) },
    { label: tr('Duplica'), action: () => s.set({ connDialog: { def: { ...conn, id: undefined, name: `${conn.name} (copia)` } } }) },
    ...(conn.engine === 'mssql' && conn.auth !== 'sql' ? [{ label: tr('Esci dall\'account Microsoft'), action: async () => { await api.entra.signOut(conn.id); await s.closeConn(conn.id); toggle(conn.id, false); } }] : []),
    { label: tr('Elimina'), danger: true, action: remove },
  ] : [
    state === 'open' ? { label: tr('Disconnetti'), action: disconnect } : { label: tr('Connetti'), action: () => { connect().then((ok) => ok && toggle(conn.id, true)); } },
    { label: tr('Nuovo SQL'), action: () => newDoc({ connId: conn.id, db: conn.database || null }) },
    { label: tr('Copia database…'), action: () => { connect().then((ok) => ok && s.set({ task: { kind: 'copy', connId: conn.id, db: null } })); } },
    { label: tr('Elimina database…'), danger: true, action: () => { connect().then((ok) => ok && s.set({ task: { kind: 'dropdb', connId: conn.id, db: null } })); } },
    { label: tr('Prestazioni e ottimizzazione'), action: () => openServerTool(conn.id, 'perf') },
    { label: tr('Processi e transazioni'), action: () => openServerTool(conn.id, 'procs') },
    { label: tr('Log del server'), action: () => openServerTool(conn.id, 'logs') },
    { label: tr('Cerca nel server…'), action: () => openServerTool(conn.id, 'search') },
    { label: tr('Monitor sessioni'), disabled: state !== 'open', action: () => openServerTool(conn.id, 'monitor') },
    { label: tr('Utenti e privilegi'), disabled: state !== 'open', action: () => openServerTool(conn.id, 'users') },
    { label: tr('Esegui file SQL…'), disabled: state !== 'open', action: () => s.set({ task: { kind: 'restore', connId: conn.id, db: null } }) },
    { label: tr('Aggiorna'), action: () => { refreshExplorer(conn.id); if (state === 'open') loadDatabases(conn.id, true); }, disabled: state !== 'open' },
    'sep',
    { label: tr('Modifica connessione…'), action: () => s.set({ connDialog: { def: conn } }) },
    { label: tr('Duplica'), action: () => s.set({ connDialog: { def: { ...conn, id: undefined, name: `${conn.name} (copia)` } } }) },
    { label: tr('Elimina'), danger: true, action: remove },
  ];
  const info = s.connState[conn.id]?.info;
  const err = s.connState[conn.id]?.error;
  const where = tds ? `${conn.auth === 'sql' ? `${conn.user}@` : ''}${conn.host}${conn.database ? ` / ${conn.database}` : ''}${conn.readOnly !== false ? tr(' (sola lettura)') : ''}` : conn.socket ? conn.socket : `${conn.user}@${conn.host}:${conn.port}${conn.ssh?.enabled ? ` via ${conn.ssh.host}` : ''}`;
  return (
    <Node id={conn.id} depth={0} icon="server"
      label={<><span className={`dot ${state}`} style={conn.color ? { outline: `2px solid ${conn.color}` } : undefined} />{conn.name}</>}
      hint={state === 'connecting' ? tr('connessione…') : info ? (tds ? info.version.replace(/ [\d.]+$/, '') : info.version.split('-')[0]) : undefined}
      title={`${where}${info ? `\n${info.version} (${info.user})` : ''}${err ? `\n${err}` : ''}`}
      onExpand={() => { connect().then((ok) => { if (!ok) toggle(conn.id, false); }); }}
      menu={menu}>
      {() => dbs?.data ? dbs.data.map((db) => (
        <Scope.Provider key={db} value={{ connId: conn.id, db }}>
        <Node key={db} id={`${conn.id}/${db}`} label={db} icon="database" depth={1} dim={SYSTEM_DBS.has(db)} drag={qid(conn.id, db)}
          onExpand={() => expandDb(db)}
          menu={tds ? [
            { label: tr('Nuovo SQL'), action: () => newDoc({ connId: conn.id, db }) },
            'sep',
            { label: tr('Aggiorna'), action: () => { s.dropMeta(`${conn.id}/${db}/`); expandDb(db); } },
            { label: tr('Copia nome'), action: () => copy(db) },
          ] : [
            { label: tr('Nuovo SQL'), action: () => newDoc({ connId: conn.id, db }) },
            { label: 'Nuova tabella…', action: () => openDesigner(conn.id, db, null) },
            { label: 'Diagramma ER (editor visuale)', action: () => openEr(conn.id, db) },
            { label: 'Query Builder', action: () => openQueryBuilder(conn.id, db) },
            { label: 'Confronta con…', action: () => openCompare(conn.id, db) },
            { label: 'Manutenzione tabelle…', action: () => openMaint(conn.id, db) },
            { label: tr('Genera dati di test…'), action: () => openDbTool(conn.id, db, 'datagen') },
            { label: tr('Documentazione del database…'), action: () => openDbTool(conn.id, db, 'docgen') },
            { label: tr('Cerca nel database…'), action: () => { const d = openServerTool(conn.id, 'search'); useStore.getState().updateDoc(d.id, { search: { text: d.search?.text ?? '', db } }); } },
            { label: tr('Copia database…'), action: () => s.set({ task: { kind: 'copy', connId: conn.id, db } }) },
            { label: tr('Rinomina database…'), action: () => s.set({ task: { kind: 'renamedb', connId: conn.id, db } }), disabled: SYSTEM_DBS.has(db) },
            { label: tr('Indici: duplicati, inutilizzati, mancanti'), action: () => openServerTool(conn.id, 'perf', { tab: 'indexes', db }) },
            'sep',
            { label: 'Backup…', action: () => s.set({ task: { kind: 'backup', connId: conn.id, db } }) },
            { label: 'Ripristina / esegui file SQL…', action: () => s.set({ task: { kind: 'restore', connId: conn.id, db } }) },
            { label: 'Importa dati…', action: () => s.set({ task: { kind: 'import', connId: conn.id, db } }) },
            'sep',
            { label: tr('Elimina database…'), danger: true, action: () => s.set({ task: { kind: 'dropdb', connId: conn.id, db } }) },
            'sep',
            { label: 'Aggiorna', action: () => { s.dropMeta(`${conn.id}/${db}/`); expandDb(db); } },
            { label: 'Copia nome', action: () => copy(db) },
          ]}>
          {() => <DbChildren c={conn.id} db={db} depth={2} />}
        </Node>
        </Scope.Provider>
      )) : state === 'error' ? <Status entry={{ error: err }} depth={1} /> : <Status entry={dbs} depth={1} />}
    </Node>
  );
}

export default function Explorer() {
  const conns = useStore((s) => s.conns);
  const setStore = useStore((s) => s.set);
  const selected = useStore((s) => s.selectedConn);
  const selectedObj = objectOf(useStore((s) => s.selectedNode));
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const toggle = (k: string, v?: boolean) => setOpen((o) => {
    const n = new Set(o);
    if (v ?? !n.has(k)) n.add(k); else n.delete(k);
    return n;
  });

  return (
    <Tree.Provider value={{ open, toggle, filter }}>
      <div className="explorer">
        <div className="panel-title">
          {tr('Database Explorer')}
          <div className="spacer" />
          <button className="icon-btn" title={tr('Nuova connessione')} onClick={() => setStore({ connDialog: { def: {} } })}><Icon name="addConn" /></button>
          <button className="icon-btn" title={tr('Proprietà dell\'oggetto selezionato: date di creazione e modifica, dimensioni, definer')} disabled={!selectedObj}
            onClick={() => { if (selectedObj) props(selectedObj.connId, selectedObj.db, selectedObj.kind, selectedObj.name); }}><Icon name="info" /></button>
          <button className="icon-btn" title={tr('Aggiorna')} disabled={!selected} onClick={() => { if (selected) { refreshExplorer(selected); loadDatabases(selected, true); } }}><Icon name="refresh" /></button>
        </div>
        <input className="filter" placeholder={tr('Filtra oggetti…')} value={filter} onChange={(e) => setFilter(e.target.value)} />
        <div className="tree">
          {conns.length === 0 && (
            <div className="tree-empty">
              {tr('Nessuna connessione.')}
              <button onClick={() => setStore({ connDialog: { def: {} } })}>{tr('Nuova connessione…')}</button>
            </div>
          )}
          {conns.map((c) => <ConnNode key={c.id} conn={c} />)}
        </div>
      </div>
    </Tree.Provider>
  );
}
