<p align="center"><img src="build/icons/128x128.png" width="96" alt="MiB-SQL"></p>

# MiB-SQL

[Italiano](README.md) · **English**

Educational IDE for **MariaDB and MySQL** (and, read only, **Microsoft Fabric Warehouse / SQL Server**) on Linux, inspired by [dbForge Studio](https://www.devart.com/dbforge/) (which runs on Linux only through CrossOver/Wine). Electron + React + Monaco, native `mariadb` driver. The interface is available in Italian and English (globe button at the end of the toolbar).

![Process manager in English](docs/screenshot-32.png)

![Performance advice in English](docs/screenshot-33.png)

## What's new in 1.14.0

- **Rename database** (right-click the database) and **move tables to another database** (right-click a table or the Tables folder): tables move with one atomic `RENAME TABLE`, no data copied; triggers, views, routines and events are re-created and the old database is dropped only if everything succeeded

## What's new in 1.13.0

- **Grid**: on tables without a primary key "Delete rows" now works, as in HeidiSQL: the row is matched on every column (`<=>`, NULLs included) with `LIMIT 1`, and everything is rolled back unless exactly one row matches. Rows with spatial or truncated binary values are still excluded

## What's new in 1.12.2

- **Analysis Services**: verified against a real cube (SSAS 2012 through msmdpump.dll); the profile's catalog spelled in another case is no longer listed twice in the Explorer

## What's new in 1.12.1

- **Copy database with rows over max_allowed_packet**: during the copy the target server's `max_allowed_packet` is raised to 1 GB (when the account may) and then put back; before, a row bigger than the limit stopped the copy with ECONNRESET

## What's new in 1.12.0

- **Drop database…**: right-click a database (preselected) or the connection (to drop several, *All*/*None*); confirm by typing DROP, server name and host highlighted, outcome per database

## What's new in 1.11.0

- **Copying several databases with cross-database views**: tables and data of every chosen database first, then views, routines, triggers and events of all of them, retried for views reading views of other databases; copied under another name, references point to the copies. Views reading databases that were not copied no longer stop the copy: they are listed in the outcome with the reason
- **Big rows**: INSERTs adapt to the target server's `max_allowed_packet` (no more "Got a packet bigger than…" or ECONNRESET with large text and blobs)

## What's new in 1.10.2

- **Copy database**: **+ New connection…** in the *Target connection* list creates the target server without closing the dialog; the saved connection becomes the target right away

## What's new in 1.10.1

- **Copy database** from the home page or Tools asks only for the connection and opens the dialog with the list of databases to tick (it used to ask for a single database); the list is always open

## What's new in 1.10.0

- **Copy several databases at once**: in the *Copy database* dialog (also from the connection's context menu) tick the databases to copy, *All*/*None*; to another server or locally they keep their names, on the same server they get an editable suffix (`_copia`). Copied one after the other with the outcome of each; *Only the first N rows* applies to all
- **Copy tables…**: right-click a table or the Tables folder, pick the tables with *All*/*None*, target on any connection; when the target database exists *copy into it* is proposed

## What's new in 1.9.1

- **Analysis Services**: a server name instead of the XMLA address (`https://…/msmdpump.dll`) now fails the connection right away with the error message, instead of showing it open without contacting the server

## What's new in 1.9.0

- **SQL Server Analysis Services cubes** (read-only): new connection type through the XMLA HTTP endpoint (`…/msmdpump.dll` published on IIS), Windows (NTLM, `DOMAIN\user`) or Basic authentication over HTTPS. Database Explorer with catalogs, cubes, measures by measure group, dimensions → hierarchies → levels (double click: unique name into the editor; on a cube: new MDX query); **MDX** and **DAX** queries with grid, chart, pivot and export; the AI assistant writes MDX/DAX. The direct TCP connection used by SSMS is not available on Linux

## What's new in 1.8.2

- **Copy database with limited rows**: in the *Copy database* dialog, **Only the first rows of each table** (100 by default) copies the full structure, views and routines but only the first N rows of each table. Handy for a lightweight local development copy of a production database; foreign keys may point to rows that were not copied

## What's new in 1.8.1

- **Explorer by schema** (Microsoft Fabric / SQL Server): tables, views, procedures and functions are grouped into per-schema subfolders (`dbo`, `DB_AC`, …) with a count; inside a folder the short name is shown, the full `schema.object` name stays in the tooltip and in everything inserted into the editor. Right-click the folder › *Show flat list* / *Group by schema*; the choice is remembered. With a single schema the list stays flat

## What's new in 1.6.2

- **Properties of tables, views and routines**: right-click the object in the Database Explorer › *Properties…*, or the **ⓘ** button at the top of the Explorer with the object selected. Creation date, last data and definition change, engine, rows, data and index size, AUTO_INCREMENT, collation, definer, comment; *Copy* and *Show DDL*
- the Explorer no longer stays on "Loading…" while another session runs a long `CREATE TABLE … SELECT` or `ALTER`: the locked table is listed without engine and rows
- the SQL editor's right-click menu has its background again (it was transparent)
- toolbar: labels give way to the space actually free, connection and database stay visible
- AppImage: the first start adds the menu entry and installs the icon (GNOME used to show a generic one)

![Table properties](docs/screenshot-44.png)

## What's new in 1.6.1

- **Resizable rows and columns in results**, text formatting kept
  - **↕ Full rows** button above the grid: every row as tall as its content, wrapped text, line breaks, tabs and indentation as in the value (JSON, multi-line text)
  - columns: drag the header edge, **double-click** it to fit the longest text (all selected columns at once)
  - rows: drag the **bottom edge of the row number**, double-click to fit the content (all selected rows at once)
  - right click: *Fit column width*, *Fit row height*, *Reset sizes*
  - multi-line editing in the grid: **Alt+Enter** adds a new line, Enter confirms

![Full rows in the result grid](docs/screenshot-43.png)

## What's new in 1.6

- **Dependencies and safe rename** (*Dependencies and rename* tile on the home page, *Tools* menu, or right click on a table, view, column, procedure or function in the Database Explorer)
  - **Used by**: foreign keys pointing to the table or column, views, procedures, functions, triggers and events using it, in every visible database; for a column also indexes, generated columns and CHECK constraints
  - **Uses**: tables and views read or written by a view or routine; for a routine also who calls it
  - **Rename** a table, view or column: RENAME TABLE / RENAME COLUMN plus automatic update of the views, routines, triggers and events using it (OR REPLACE, or DROP + CREATE restoring privileges on MySQL)
  - only certain references are rewritten (qualified names such as `alias.column` or `db.table`, names in FROM/JOIN/UPDATE/INTO, NEW./OLD. in the table's triggers); strings and comments stay untouched; ambiguous names are listed with their line to check by hand
  - views keep their output column name (`AS qty`), so their users are not affected
  - script preview, "Open as script" to run it by hand, step-by-step execution with the outcome of each object

![Dependencies of a procedure](docs/screenshot-41.png)

## What's new in 1.5

- **Microsoft Fabric Warehouse** (and SQL Server / Azure SQL), **read only**: new connection › *Database type* › *Microsoft Fabric Warehouse / SQL Server*, server = the warehouse's SQL connection string
  - **Microsoft Entra ID** sign-in in the browser (MFA included) or with a device code; the sign-in is kept (encrypted in the keyring) until the token expires; "Sign out" from the connection's context menu
  - Database Explorer with every warehouse and lakehouse of the workspace, tables and views as `schema.name`, columns, definitions; double click = first 1000 rows
  - T-SQL editor: batches separated by `GO`, variables, `PRINT` in the messages, Cancel, errors with their line; completion with `[names]`
  - results, export (CSV, Excel, JSON, SQL), history, snippets and the AI assistant (writing T-SQL)
  - the connection refuses INSERT, UPDATE, DELETE, CREATE, DROP, EXEC… (can be turned off in its properties)

![Microsoft Fabric: explorer and results](docs/screenshot-39.png)

## What's new in 1.4.1

- **Black window at startup** fixed: hardware acceleration is off by default (some video drivers left the window black); `--enable-gpu` turns it back on

## What's new in 1.4

- **Database search** (magnifier button, Ctrl+Shift+D, right click on a connection or database): a text in the names of tables, columns, indexes, views, routines, triggers and events, in their code, in comments and in data, with highlighted matches
- **Server logs**: error log (performance_schema.error_log, the log file or the systemd journal), slow query log and general log, with filters; turn logs on and off from the app
- **Copy database** to another database, on the same server or another connection
- **Built-in updates**: a notice when a new release is out, release notes and «Update now» (the AppImage is replaced and the app restarts, the .deb is installed with apt)
- Test data: composite foreign keys; Processes: one-click install of the METADATA_LOCK_INFO plugin on MariaDB

![Database search](docs/screenshot-34.png)

![Update available](docs/screenshot-38.png)

## What's new in 1.3

- **Performance** (toolbar, start page, right click on the connection): server configuration advice with a score, heaviest queries, duplicate/unused/missing indexes, query analysis and tuning, variables
- **Processes**: running connections and queries, open transactions, who blocks whom (row and metadata locks), summaries, latest deadlock; kill one or more connections
- **Test data**: fills tables with realistic data respecting types, foreign keys and unique values
- **Database documentation** as HTML or Markdown, with a relationship diagram
- **Italian and English interface**
- Object editor on MySQL: privileges on a routine are granted again automatically after DROP + CREATE

## Features

**Connections and explorer**
- Saved profiles with an environment color, passwords in the system keyring, TCP, Unix socket, SSL/TLS, **SSH tunnel**
- Database Explorer with tables, views, procedures, functions, triggers, events, columns, indexes and foreign keys; context menus for every object

**SQL editor**
- Monaco with schema completion (aliases too), one session per document, run script/selection/current statement, execution plan, cancel
- Errors underlined at the server's line, tabs restored at startup
- **Formatter** (Ctrl+Shift+F), **query history**, **snippets** (prefix + Tab)
- **Query profiler** (Ctrl+Shift+P): stages, session counters, actual plan, hints
- Right click › **Analyze and optimize query**

**Results and data editing**
- Virtualized grid with streaming, sorting, filters, copy, value viewer, binary columns
- Editable results for single tables with a primary key, SQL preview, one transaction with conflict checks
- Export to CSV, Excel, JSON and SQL INSERT

**Visual editors**
- **Table designer** (columns, indexes, foreign keys, CHECK constraints, partitions) generating minimal CREATE/ALTER
- **ER diagram** with visual relation drawing, PNG/SVG export
- **Query Builder**: drag tables and columns, joins from foreign keys, filters, grouping

**Compare, backup, import**
- Schema and data compare with a synchronization script (constant memory on large tables)
- Own SQL dump (also .sql.gz), streaming restore of any dump, CSV/Excel/JSON import wizard

**Objects and maintenance**
- Views, procedures, functions, triggers and events edited as documents and applied with CREATE OR REPLACE (or DROP + CREATE with automatic restore on MySQL); run routines with parameters
- Table maintenance: size and fragmentation, Analyze, Optimize, Check, Repair, Checksum

**Performance and tuning**
- **Advice**: more than 30 checks on server counters and variables (buffer pool and disk reads, redo log, temporary tables on disk, sorts, joins without an index, full scans, table and thread caches, query cache, connection limits, failed logins, slow log, performance_schema, locks and deadlocks, MyISAM tables, tables without a primary key or fragmented) with a score, an explanation and a proposed fix: **Apply now** (SET GLOBAL, SET PERSIST on MySQL 8) or **Copy for my.cnf**
- **Heavy queries** grouped by shape from performance_schema or from the slow query log on a table (enabled in one click without a restart)
- **Indexes**: duplicate and redundant, never used since startup (keeping those needed by foreign keys and UNIQUE constraints), tables without a primary key with the statement to add one, tables read without an index, low-selectivity indexes
- **Query tuning**: EXPLAIN without running the query, recognized problems (full scans, joins without an index, filesort, temporary tables, functions on indexed columns, leading-wildcard LIKE, implicit conversions, OR on different columns, NOT IN subqueries, large OFFSETs, SELECT *, ORDER BY RAND()) and **suggested indexes** created in one click; **Try the index…** (SELECT only) really creates it, times the query before and after (median of 3 runs, plans side by side) and always drops it again, so you decide on numbers
- **Variables** that matter most for performance, with explanations, editable

**Processes and transactions**
- Auto-refreshed list, sortable and filterable, multi-select to kill queries or connections, "select idle for ≥ N s"
- Colors for blockers, waiting threads and idle connections holding an open transaction
- Thread details: query, transaction, who waits and who blocks, **plan of the running statement**
- **Locks**: every blocking thread with all the threads it holds up, row and metadata locks, "Kill the blocker"; summaries by user, host, database, command or state; **latest deadlock** split by transaction

**Test data**
- Generators proposed from column names and types (names, emails matching the name, phones, cities, addresses, companies, URLs, IPs, UUIDs, words, sentences, numbers, dates, ENUM values, patterns, JSON, binaries, sequences, SQL expressions), Italian or English data, % of NULLs
- Parents inserted before children, foreign keys filled with existing values, unique columns and composite keys without duplicates; same seed, same data; script or direct insert in batches

**Database documentation**
- Single-page HTML (contents, summary, relationship diagram, light/dark and print styles) or Markdown, with columns, keys, indexes, foreign keys in both directions, CHECK constraints, triggers, views, routines and events

**Users, monitor, AI assistant, themes**
- Users and privileges editor, live session monitor with charts
- AI assistant (Claude) beside the SQL editor: SQL from plain language, explain, fix, optimize; nothing runs without you
- Light, dark or system theme

## Installation

From the [releases](https://github.com/mbulloni/MiB-SQL/releases):

```bash
sudo apt install ./mib-sql_x.y.z_amd64.deb    # Debian/Ubuntu
chmod +x MiB-SQL-*.AppImage && ./MiB-SQL-*.AppImage   # any distribution (Ubuntu 24.04 needs libfuse2t64)
```

Since 1.4.1 hardware acceleration is off: with some GPU drivers (virtual machines, nouveau, older Intel) the window stayed black. To turn it back on: `--enable-gpu` (or `MIBSQL_ENABLE_GPU=1`). With 1.4.0, `--disable-gpu` avoids the black window.

## Development

```bash
npm install
npm run dev        # Vite (port 5174) + Electron
npm test
npm run typecheck
npm run dist       # AppImage and .deb in release/
node scripts/i18n-keys.mjs   # texts missing from locales/en.json
```

UI texts are written in Italian inside `t('…')` calls; `locales/en.json` maps each text to English (missing ones fall back to Italian, and a test fails).

Test database: `scripts/demo.sql` creates `mibsql_demo` and the `mibsql`/`mibsql` user limited to it.

## Known limits

See the Italian [README](README.md#limiti-noti). In short: log files of remote servers are readable only through log tables or the FILE privilege; searching data reads every table; grid edits use their own connection; DDL is not transactional; performance_schema (or the slow log / userstat) is needed for heavy queries and unused indexes; index suggestions are heuristic; without the PROCESS privilege only your own connections are visible; the AppImage must live in a writable folder for self-update; server error messages follow the server's lc_messages. Dependencies are found in the code text (dynamic SQL is not seen) and routines of other definers without privileges are not updated by a rename. Microsoft Fabric / SQL Server connections offer explorer, editor, results, export, history, snippets and the assistant only (no grid editing, plan, profile or the MariaDB tools); DECIMAL values past 15 significant digits lose precision; tested against SQL Server 2022 in Docker and with the real Microsoft sign-in start, not yet on a real Fabric warehouse.

## License

MIT
