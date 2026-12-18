<p align="center"><img src="build/icons/128x128.png" width="96" alt="MiB-SQL"></p>

# MiB-SQL

**Italiano** · [English](README.en.md)

IDE educativo per **MariaDB e MySQL** (e, in sola lettura, **Microsoft Fabric Warehouse / SQL Server**) su Linux, ispirato a [dbForge Studio](https://www.devart.com/dbforge/) (che su Linux gira solo tramite CrossOver/Wine). Electron + React + Monaco, driver nativo `mariadb`.

![Pagina iniziale con gli editor visuali](docs/screenshot-16.png)

![Database Explorer ed editor SQL](docs/screenshot-1.png)

## Novità della v1.15.0

- **Server MCP in sola lettura** per gli assistenti AI (Claude Code, Claude Desktop…): `mib-sql --mcp` si avvia senza finestra e parla MCP su stdio. Per ogni connessione MariaDB/MySQL va attivata la casella **«Consenti agli assistenti AI l'accesso in sola lettura (MCP)»** nella finestra della connessione (predefinito: spenta). Strumenti: `list_connections`, `test_connection`, `list_databases`, `list_tables`, `describe_table`, `run_query`, `explain_query`, `list_history`, `list_snippets`
- Sicurezza: una sola istruzione di lettura per chiamata, eseguita in una transazione `READ ONLY` (il server rifiuta qualsiasi scrittura, anche da funzioni), limite di 30 secondi e righe restituite limitate; la password resta nel portachiavi e non viene mai restituita. Registrazione: `claude mcp add mib-sql -- /opt/MiB-SQL/mib-sql --mcp` (con l'AppImage: il percorso del file seguito da `--mcp`)

## Novità della v1.14.0

- **Rinomina database** (tasto destro sul database) e **sposta tabelle in un altro database** (tasto destro su una tabella o sulla cartella Tabelle): le tabelle passano con un solo `RENAME TABLE` atomico, senza copiare i dati; trigger, viste, routine ed eventi vengono ricreati e il vecchio database è eliminato solo se tutto è riuscito

## Novità della v1.13.0

- **Griglia**: sulle tabelle senza chiave primaria «Elimina righe» ora funziona, come in HeidiSQL: la riga è cercata su tutte le colonne (`<=>`, NULL compresi) con `LIMIT 1`, e l'operazione è annullata se non trova esattamente una riga. Restano escluse le righe con valori spaziali o binari troncati

## Novità della v1.12.2

- **Analysis Services**: verificato con un cubo reale (SSAS 2012 via msmdpump.dll); il catalogo del profilo scritto con maiuscole diverse non compare più due volte nell'Explorer

## Novità della v1.12.1

- **Copia database con righe oltre max_allowed_packet**: durante la copia il `max_allowed_packet` del server di destinazione viene portato a 1 GB (se l'utente ha i privilegi) e poi rimesso com'era; prima una riga più grande del limite interrompeva la copia con ECONNRESET

## Novità della v1.12.0

- **Elimina database…**: tasto destro su un database (già selezionato) o sulla connessione (per eliminarne più di uno, *Tutti*/*Nessuno*); conferma scrivendo ELIMINA, nome e host del server in evidenza, esito per database

## Novità della v1.11.0

- **Copia di più database con viste tra database**: prima tabelle e dati di tutti i database scelti, poi viste, routine, trigger ed eventi di tutti, con nuovi tentativi per le viste che leggono viste di altri database; copiando con un altro nome i riferimenti puntano alle copie. Le viste che leggono database non copiati non bloccano più la copia: sono elencate nell'esito con il motivo
- **Righe grandi**: gli INSERT si adattano al `max_allowed_packet` del server di destinazione (niente più «Got a packet bigger than…» o ECONNRESET con testi e blob grandi)

## Novità della v1.10.2

- **Copia database**: nella tendina *Connessione di destinazione* la voce **+ Nuova connessione…** crea il server di destinazione senza chiudere la finestra; la connessione salvata diventa subito la destinazione

## Novità della v1.10.1

- **Copia database** dalla pagina iniziale o da Strumenti chiede solo la connessione e apre la finestra con l'elenco dei database da spuntare (prima chiedeva un solo database); l'elenco è sempre aperto

## Novità della v1.10.0

- **Copia di più database in una volta**: nella finestra *Copia database* (anche dal tasto destro sulla connessione) si spuntano i database da copiare, *Tutti*/*Nessuno*; verso un altro server o in locale mantengono il nome, sullo stesso server prendono un suffisso modificabile (`_copia`). Copiati uno dopo l'altro con l'esito di ciascuno; *Solo le prime N righe* vale per tutti
- **Copia tabelle…**: tasto destro su una tabella o sulla cartella Tabelle, scelta delle tabelle con *Tutte*/*Nessuna*, destinazione su qualsiasi connessione; se il database di destinazione esiste viene proposto *copia dentro*

## Novità della v1.9.1

- **Analysis Services**: con un nome di server al posto dell'indirizzo XMLA (`https://…/msmdpump.dll`) la connessione ora fallisce subito con il messaggio d'errore, invece di risultare aperta senza aver contattato il server

## Novità della v1.9.0

- **Cubi SQL Server Analysis Services** (sola lettura): nuovo tipo di connessione tramite l'endpoint XMLA via HTTP (`…/msmdpump.dll` pubblicato su IIS), accesso Windows (NTLM, utente `DOMINIO\utente`) o Basic su HTTPS. Database Explorer con cataloghi, cubi, misure per gruppo, dimensioni → gerarchie → livelli (doppio clic: nome univoco nell'editor; sul cubo: nuova query MDX); query **MDX** e **DAX** con risultati in griglia, grafico, pivot ed export; l'assistente AI scrive MDX/DAX. Il collegamento TCP diretto usato da SSMS non è disponibile su Linux

## Novità della v1.8.2

- **Copia database con righe limitate**: nella finestra *Copia database* l'opzione **Solo le prime righe di ogni tabella** (100 di partenza) copia struttura, viste e routine complete ma solo i primi N record per tabella. Utile per avere in locale una copia leggera di un database di produzione su cui sviluppare; le chiavi esterne possono puntare a righe non copiate

## Novità della v1.8.1

- **Explorer per schema** (Microsoft Fabric / SQL Server): tabelle, viste, procedure e funzioni sono raggruppate in sottocartelle per schema (`dbo`, `DB_AC`, …) con il conteggio; dentro la cartella il nome è quello corto, il nome completo `schema.oggetto` resta nel tooltip e in tutto ciò che si inserisce nell'editor. Tasto destro sulla cartella › *Mostra elenco unico* / *Raggruppa per schema*; la scelta viene ricordata. Con un solo schema l'elenco resta piatto

## Novità della v1.7

- **Grafici sui risultati**: pulsante **Grafico** nella barra sopra la griglia (oppure tasto destro su una colonna › *Grafico per «colonna»*). Colonne, barre, linee, aree e dispersione; asse X, valore con aggregazione (somma, conteggio, media, minimo, massimo, valori distinti), serie da una colonna, colonne impilate, ordinamento per valore. Date riconosciute anche quando il server le restituisce come testo, asse temporale vero per linee e aree. Legenda cliccabile, tooltip con tutte le serie, colori validati per daltonismo in tema chiaro e scuro; oltre 8 serie o 50 categorie il resto confluisce in «Altro». *Immagine ▾*: copia negli appunti, salva PNG o SVG
- **Tabella pivot**: pulsante **Pivot**. Righe e colonne su una o più colonne, valore e aggregazione, totali calcolati dalle righe (le medie restano corrette), scala di colore. **Doppio clic su una cella**: torna alla griglia filtrata sulle righe che la compongono. *Grafico* apre lo stesso raggruppamento come grafico; *Copia* ed *Esporta…* (CSV, JSON, SQL, Excel)
- **Prova l'indice** (Ottimizza query): tempi prima/dopo e piani a confronto per ogni indice suggerito, senza lasciare tracce nello schema
- grafico e pivot usano le righe visibili: filtri, ricerca e modifiche non ancora applicate compresi; rieseguendo la stessa query restano impostati

![Grafico a linee con una serie per regione](docs/screenshot-45.png)

![Tabella pivot con scala di colore](docs/screenshot-46.png)

## Novità della v1.6.2

- **Proprietà di tabelle, viste e routine**: tasto destro sull'oggetto nel Database Explorer › *Proprietà…*, oppure pulsante **ⓘ** in alto nell'Explorer con l'oggetto selezionato. Data di creazione, ultima modifica dei dati e della definizione, motore, righe, dimensioni di dati e indici, AUTO_INCREMENT, collation, definer, commento; *Copia* e *Mostra DDL*
- l'Explorer non resta più su «Caricamento…» mentre un'altra sessione esegue un `CREATE TABLE … SELECT` o un `ALTER` lungo: la tabella bloccata compare senza motore e righe
- menu del tasto destro nell'editor SQL con lo sfondo corretto (era trasparente)
- barra strumenti: le etichette si nascondono in base allo spazio libero reale, connessione e database restano sempre visibili
- AppImage: al primo avvio crea la voce di menu e installa l'icona (prima GNOME mostrava un'icona generica)

![Proprietà di una tabella](docs/screenshot-44.png)

## Novità della v1.6.1

- **Righe e colonne ridimensionabili nei risultati**, con la formattazione del testo mantenuta
  - pulsante **↕ Righe intere** nella barra sopra la griglia: ogni riga è alta quanto il suo contenuto, testo a capo, ritorni a capo, tabulazioni e rientri come nel valore (JSON, testi su più righe)
  - colonne: trascinare il bordo dell'intestazione, **doppio clic** sul bordo per adattarla al testo più lungo (tutte le colonne selezionate insieme)
  - righe: trascinare il **bordo inferiore del numero di riga**, doppio clic per adattarla al contenuto (tutte le righe selezionate insieme)
  - tasto destro: *Adatta larghezza colonne*, *Adatta altezza righe*, *Ripristina dimensioni*
  - modifica in griglia su più righe: **Alt+Invio** va a capo, Invio conferma

![Righe intere nella griglia dei risultati](docs/screenshot-43.png)

## Novità della v1.6

- **Dipendenze e rinomina sicura** (riquadro *Dipendenze e rinomina* nella pagina iniziale, menu *Strumenti*, oppure tasto destro su tabella, vista, colonna, procedura o funzione nel Database Explorer)
  - **Usato da**: chiavi esterne che puntano alla tabella o alla colonna, viste, procedure, funzioni, trigger ed eventi che la usano, in tutti i database visibili; per una colonna anche indici, colonne generate e vincoli CHECK
  - **Usa**: tabelle e viste lette o scritte da una vista o da una routine; per una routine anche chi la chiama (CALL, funzioni)
  - **Rinomina** tabella, vista o colonna: RENAME TABLE / RENAME COLUMN e aggiornamento automatico di viste, routine, trigger ed eventi che la usano (OR REPLACE, oppure DROP + CREATE con ripristino dei privilegi su MySQL)
  - vengono riscritti solo i riferimenti certi (nomi qualificati come `alias.colonna` o `db.tabella`, nomi in FROM/JOIN/UPDATE/INTO, NEW./OLD. nei trigger della tabella); stringhe e commenti restano intatti; i nomi ambigui (es. una colonna senza tabella davanti in un'istruzione con più tabelle) sono elencati con la riga da verificare a mano
  - nelle viste il nome della colonna in uscita (`AS qty`) resta invariato, così chi usa la vista non si accorge della rinomina
  - anteprima dello script, «Apri come script» per eseguirlo a mano, esecuzione passo per passo con l'esito di ogni oggetto

![Dipendenze di una procedura](docs/screenshot-41.png)

![Rinomina di una colonna con anteprima](docs/screenshot-42.png)

## Novità della v1.5

- **Microsoft Fabric Warehouse** (e SQL Server / Azure SQL) in **sola lettura**: nuova connessione › *Tipo di database* › *Microsoft Fabric Warehouse / SQL Server*, server = stringa di connessione SQL del warehouse
  - accesso **Microsoft Entra ID** nel browser (con MFA) o con codice dispositivo; l'accesso resta salvato (cifrato nel portachiavi) finché il token non scade; «Esci dall'account» dal tasto destro sulla connessione
  - Database Explorer con tutti i warehouse e lakehouse del workspace, tabelle e viste come `schema.nome`, colonne, definizioni; doppio clic = prime 1000 righe
  - editor T-SQL: batch separati da `GO`, variabili, `PRINT` nei messaggi, Annulla, errori con la riga; completamento con `[nomi]`
  - risultati, export (CSV, Excel, JSON, SQL), cronologia, snippet e assistente AI (che scrive T-SQL)
  - la connessione blocca INSERT, UPDATE, DELETE, CREATE, DROP, EXEC… (si può togliere nelle proprietà)

![Microsoft Fabric: explorer e risultati](docs/screenshot-39.png)

![Connessione a Microsoft Fabric](docs/screenshot-40.png)

## Novità della v1.4.1

- **Finestra nera all'avvio** risolta: l'accelerazione grafica è spenta di default (alcuni driver video lasciavano la finestra nera); `--enable-gpu` la riattiva

## Novità della v1.4

- **Cerca nel database** (pulsante con la lente, Ctrl+Maiusc+D, tasto destro su connessione o database): un testo nei nomi di tabelle, colonne, indici, viste, routine, trigger ed eventi, nel loro codice, nei commenti e nei dati
- **Log del server**: errori, query lente e log generale, con filtri; si attivano e disattivano dall'app
- **Copia database**: struttura, dati e routine in un altro database, sullo stesso server o su un'altra connessione
- **Aggiornamenti integrati**: avviso quando esce una nuova versione, novità e «Aggiorna ora» (AppImage sostituito e riavvio, .deb installato con apt)
- Generatore di dati: chiavi esterne su più colonne; Processi: installazione con un clic del plugin METADATA_LOCK_INFO su MariaDB
- Correzioni: connessioni il cui database predefinito è stato eliminato, conferme e pulsanti di alcune finestre rimasti in italiano nell'interfaccia inglese

## Novità della v1.3

- **Prestazioni** (pulsante in toolbar, pagina iniziale, tasto destro sulla connessione): consigli sulla configurazione del server con punteggio, query più pesanti, indici duplicati/inutilizzati/mancanti, analisi e ottimizzazione di una query, variabili
- **Processi**: connessioni e query in corso, transazioni aperte, chi blocca chi (lock di riga e di metadati), riepiloghi, ultimo deadlock; termina una o più connessioni
- **Dati di test**: riempie le tabelle con dati verosimili rispettando tipi, chiavi esterne e valori unici
- **Documentazione** del database in HTML o Markdown, con diagramma
- **Interfaccia in italiano e inglese** (globo in fondo alla toolbar)
- Editor oggetti su MySQL: i privilegi sulla routine vengono riassegnati da soli dopo DROP + CREATE

## Funzioni

**Connessioni**
- Profili salvati con colore d'ambiente (sviluppo/test/produzione: tinge scheda e barra di stato)
- Password nel portachiavi di sistema (Electron `safeStorage`); senza portachiavi vengono chieste a ogni sessione
- TCP, socket Unix, SSL/TLS (con verifica del certificato e CA), **tunnel SSH** (password, chiave privata, ssh-agent)
- Prova connessione; richiesta della password quando manca o è sbagliata

**Database Explorer**
- Database › Tabelle, Viste, Procedure, Funzioni, Trigger, Eventi; per tabella Colonne, Indici, Chiavi esterne
- Caricamento lazy da `information_schema`, filtro, conteggio righe stimato
- Menu contestuale: seleziona prime 1000 righe, conta righe, mostra DDL, genera CALL, copia/inserisci nome
- Trascina un oggetto nell'editor per inserirne il nome qualificato

**Editor SQL**
- Monaco con evidenziazione MySQL, una sessione dedicata per documento (USE, variabili, transazioni e tabelle temporanee restano per scheda)
- Autocompletamento sullo schema: tabelle, viste, routine, database, colonne delle tabelle referenziate e degli **alias** (`o.` → colonne di `orders`)
- Esegui script o selezione (F5), istruzione sotto il cursore (Ctrl+Invio), **piano di esecuzione** (Ctrl+E), interrompi (Maiusc+F5, `KILL QUERY`)
- Splitter compatibile con il client `mariadb`: stringhe, commenti, `DELIMITER` per procedure e trigger
- Errori sottolineati nell'editor alla riga indicata dal server; warning anche per le SELECT
- Schede ripristinate al riavvio, apri/salva `.sql`, `mib-sql script.sql` da terminale

**Formattatore, cronologia e snippet**
- **Formatta** (Ctrl+Maiusc+F, pulsante in toolbar o menu del tasto destro) sullo script o sulla selezione, annullabile: clausole a capo, una colonna per riga, AND/OR rientrati, subquery e CTE indentate, definizioni di CREATE TABLE e specifiche di ALTER TABLE una per riga; opzioni (▾): parole chiave maiuscole/minuscole/invariate, rientro 2 o 4, elenchi su una riga
- Lavora sui token: stringhe, identificatori tra backtick, commenti e `COUNT (*)`/`x'0A'` restano identici; i nomi di tabelle e alias non cambiano maiuscole (su Linux contano); i corpi di procedure, funzioni, trigger ed eventi mantengono la loro impaginazione
- **Cronologia query** (toolbar, Strumenti o pagina iniziale): ogni istruzione eseguita con data, durata, righe o errore, connessione e database; ricerca per parole, filtri per connessione ed esito, riapri o riesegui, elimina e svuota; password di CREATE/ALTER USER mascherate, registrazione disattivabile; resta sul computer (ultime 5.000)
- **Snippet SQL**: prefisso + Tab nell'editor (sel, ins, upd, del, gb, dup, cte, ct, fk, proc, func, trig…) con segnaposti da compilare; gestore per crearne e modificarne, «Salva selezione come snippet…» dal tasto destro

**Viste, routine, trigger ed eventi**
- Doppio clic (o «Modifica…») nell'Explorer apre la definizione in un editor: **Applica** (F5 o Ctrl+S) la salva sul server con CREATE OR REPLACE (MariaDB, viste MySQL) oppure DROP + CREATE con ripristino automatico della versione precedente se la nuova non compila (MySQL)
- «Nuova vista/procedura/funzione/trigger/evento…» dalle cartelle dell'Explorer (trigger anche dal tasto destro sulla tabella), rinomina con proposta di eliminare l'oggetto col vecchio nome, Ricarica, Elimina; errori sottolineati alla riga giusta
- Avvisi: DEFINER di un altro account (con «Usa il mio utente»), scheduler degli eventi spento; viste mostrate formattate
- **Esegui con parametri…** per procedure e funzioni: valori per i parametri IN/INOUT (NULL, espressioni), variabili per gli OUT, script CALL/SELECT in un nuovo documento

**Manutenzione tabelle**
- Strumenti › Manutenzione tabelle o tasto destro su database/tabella: dimensioni di dati e indici, spazio libero e frammentazione, ordinabili
- **Analizza** (anche con istogrammi su MariaDB), **Ottimizza**, **Controlla** (QUICK, EXTENDED, CHANGED…), **Ripara** (solo MyISAM/Aria/ARCHIVE/CSV), **Checksum**, una tabella alla volta con avanzamento e interruzione, NO_WRITE_TO_BINLOG facoltativo; messaggi del server spiegati

**Risultati**
- Griglia virtualizzata: le SELECT arrivano in streaming, fino a 50.000 righe in memoria con il totale esatto anche oltre; più resultset per script e per `CALL`
- Ordinamento, ridimensionamento colonne, selezione a celle, copia TSV (Ctrl+C, con intestazioni Ctrl+Maiusc+C)
- Visualizzatore valore (doppio clic/Invio) con JSON formattato; BLOB in esadecimale, modificabili e caricabili/salvabili da file; NULL distinti

**Modifica dati**
- Risultati da una sola tabella con chiave primaria (o UNIQUE NOT NULL) modificabili in griglia: F2, Invio, doppio clic o digitazione diretta; Ctrl+Maiusc+N imposta NULL
- Aggiungi righe (colonne non toccate = DEFAULT), Canc elimina/ripristina le righe selezionate
- Modifiche evidenziate, **anteprima SQL**, applicazione in un'unica transazione con controllo dei conflitti (riga cambiata da un altro utente → rollback completo)
- Dopo l'applicazione le righe vengono rilette: si vedono DEFAULT, AUTO_INCREMENT, trigger e `ON UPDATE CURRENT_TIMESTAMP`
- Il motivo della sola lettura è sempre indicato (join, espressioni, chiave primaria mancante)

**Designer tabelle**
- «Nuova tabella…» e «Modifica tabella…» dall'Explorer: documento a schede Colonne, Indici, Chiavi esterne, Script
- Colonne con tipo, PK, NOT NULL, AUTO_INCREMENT, predefinito (espressione SQL), commento, collation, ON UPDATE, CHECK di colonna (json_valid delle colonne JSON preservato), colonne generate VIRTUAL/STORED; riordino con ↑ ↓
- Vincoli CHECK di tabella; indici con colonne DESC
- Partizioni RANGE/LIST (anche COLUMNS) con confini e commenti, HASH/KEY con numero di partizioni; ALTER minimi (ADD/DROP/REORGANIZE PARTITION, ripartizionamento) con avviso quando si perdono o ridistribuiscono righe
- Indici PRIMARY/UNIQUE/INDEX/FULLTEXT/SPATIAL con colonne ordinate e prefissi; chiavi esterne verso qualsiasi database con ON DELETE/ON UPDATE (le colonne della chiave primaria riferita si compilano da sole)
- Engine, collation (anche CONVERT TO), commento e rinomina della tabella
- Script generato per differenza: `CREATE TABLE` o `ALTER TABLE` minimo (rinominare una colonna non ricrea indici e FK), posizioni FIRST/AFTER, FK modificate eliminate e ricreate; validazione prima dell'esecuzione e conferma se si eliminano colonne
- Svuota (TRUNCATE) ed elimina tabella dall'Explorer, con conferma
- Verificato su MariaDB 10.11, MariaDB 11.4 e MySQL 8.4

**Diagramma ER (editor visuale)**
- Pulsante «Diagramma ER» nella toolbar o nella pagina iniziale (sul database selezionato nell'Explorer, altrimenti viene chiesto quale), oppure tasto destro sul database: disposizione automatica a livelli, notazione a zampa di gallina, relazioni opzionali tratteggiate
- Pan, zoom con la rotella, trascinamento delle tabelle (disposizione salvata), ricerca, modalità «Solo chiavi», tabelle nascoste
- Modifica visuale: «+ Tabella», «🔗 Relazione» trascinando da una colonna alla colonna riferita (controllo dei tipi, regole ON DELETE/UPDATE, anteprima SQL), elimina relazione (selezione + Canc), modifica ed elimina tabelle
- Esporta PNG e SVG

**Query Builder visuale**
- Pulsante «Query Builder» nella toolbar o nella pagina iniziale, oppure tasto destro sul database: tabelle trascinate dall'Explorer o scelte dalla lista
- Join automatici dalle chiavi esterne o disegnati trascinando una colonna su un'altra; clic sul join per INNER/LEFT/RIGHT o per eliminarlo
- Colonne spuntate, alias, aggregati con GROUP BY automatico, ordinamento, filtri WHERE/HAVING (IN, BETWEEN, LIKE, IS NULL…), DISTINCT, LIMIT
- SQL in tempo reale, esecuzione nel documento (F5), apertura nell'editor SQL

**Confronto schema e dati**
- Tasto destro sul database › «Confronta con…»: origine e destinazione su qualsiasi connessione/database (⇄ per invertirle)
- Schema: tabelle (colonne, indici, chiavi esterne, opzioni), viste, funzioni, procedure, trigger, eventi; stato Uguale/Diverso/Solo in origine/Solo in destinazione, diff riga per riga, istruzioni per oggetto
- Script di sincronizzazione minimo (ALTER per differenza, CREATE, DROP solo se scelti), apribile nell'editor o eseguito sulla destinazione dopo conferma
- Dati: per ogni tabella con la stessa chiave primaria, a blocchi per chiave con memoria costante (2 milioni di righe in pochi secondi), righe uguali/diverse/solo in origine/solo in destinazione, dettaglio con le celle diverse evidenziate, script INSERT/UPDATE/DELETE eseguito in un'unica transazione (binari compresi)

**Backup, ripristino, import**
- «Backup…» sul database: dump SQL proprio (non serve mariadb-dump), in streaming, anche compresso .sql.gz: struttura, dati, viste (in ordine di dipendenza), funzioni, procedure, trigger (dopo i dati), eventi; UTC per i TIMESTAMP, DEFINER rimovibile, scelta delle tabelle
- «Ripristina / esegui file SQL…»: file di qualsiasi dimensione letti a flusso (anche .gz e dump di mariadb-dump/mysqldump, con DELIMITER e commenti /*!…*/), byte per byte (i BLOB non vengono alterati), avanzamento, continua dopo gli errori con elenco
- «Importa dati…»: CSV (separatore rilevato, virgolette, UTF-8/Latin-1), Excel .xlsx (scelta del foglio), JSON/NDJSON; anteprima con tipi dedotti, virgola decimale, date gg/mm/aaaa, valori NULL; nuova tabella (con id facoltativo) o esistente con mappatura delle colonne, INSERT/IGNORE/REPLACE, svuota prima; tutto in un'unica transazione

**Prestazioni e ottimizzazione**
- **Consigli**: oltre 30 controlli su contatori e variabili del server (buffer pool e letture da disco, redo log, tabelle temporanee su disco, ordinamenti, join senza indice, scansioni complete, cache di tabelle e thread, query cache, connessioni vicine al limite o rifiutate, tentativi falliti, log delle query lente, performance_schema, lock e deadlock, tabelle MyISAM, senza chiave primaria o frammentate) con punteggio, spiegazione e correzione proposta: **Applica ora** (SET GLOBAL, su MySQL 8 anche SET PERSIST) o **Copia per my.cnf**; collegamenti diretti a Processi, Indici, Query pesanti e Manutenzione
- **Query pesanti**: istruzioni raggruppate per forma da performance_schema (esecuzioni, tempo totale/medio/massimo, righe lette e restituite, segnali «senza indice», «temporanee su disco», «ordinamento su disco») oppure dal log delle query lente su tabella, attivabile con un clic senza riavvio; esempio reale (MySQL 8), apri nell'editor, azzera statistiche
- **Indici** del database scelto: duplicati e ridondanti (prefisso di un altro indice), mai usati dall'avvio (performance_schema, o userstat su MariaDB attivabile al volo) tenendo quelli che servono alle chiavi esterne e ai vincoli UNIQUE, tabelle senza chiave primaria con l'istruzione per aggiungerla (promuove un UNIQUE NOT NULL se c'è), tabelle lette senza indice, indici poco selettivi; le istruzioni scelte si aprono come script
- **Ottimizza query** (anche dal tasto destro nell'editor «Analizza e ottimizza query», o da Query pesanti): EXPLAIN senza eseguire la query, problemi riconosciuti (scansioni complete, join senza indice, filesort, tabelle temporanee, funzioni su colonne indicizzate, LIKE '%…', conversioni implicite, OR su colonne diverse, NOT IN con sottoquery, OFFSET grandi, SELECT *, ORDER BY RAND()) e **indici suggeriti** (uguaglianze e join, poi intervallo, poi ORDER BY/GROUP BY) da creare con un clic e piano ricalcolato; **Prova l'indice…** (solo SELECT) crea davvero l'indice, misura la query prima e dopo (mediana di 3 esecuzioni, piano a confronto) e lo elimina sempre, anche in caso di errore: si decide con i numeri se tenerlo
- **Variabili**: le più importanti per le prestazioni con spiegazione, oppure tutte, modificabili

**Processi e transazioni**
- Elenco aggiornato in automatico (o a mano), ordinabile, filtrabile, senza i thread di sistema; selezione multipla per terminare query o connessioni, «Seleziona inattive da ≥ N s»
- Righe colorate: chi blocca altri, chi è in attesa, connessioni inattive con una transazione aperta (la causa più comune dei blocchi)
- Dettaglio del thread: query formattata, transazione (età, righe bloccate e modificate, isolamento), chi aspetta e chi blocca, **piano di esecuzione della query in corso** (SHOW EXPLAIN FOR su MariaDB, EXPLAIN FOR CONNECTION su MySQL)
- **Transazioni** InnoDB aperte; **Blocchi**: per ogni thread bloccante tutti quelli che tiene fermi, anche a catena, con lock di riga (tabella, indice, modo) e di metadati (ALTER TABLE in attesa) e «Termina il bloccante»
- **Riepilogo** per utente, host, database, comando o stato; **Ultimo deadlock** letto da SHOW ENGINE INNODB STATUS, diviso per transazione con lock posseduti e attesi e vittima
- Su MariaDB senza il plugin METADATA_LOCK_INFO chi tiene un lock di metadati viene dedotto dalle transazioni aperte

**Dati di test**
- Strumenti › Generatore di dati di test, pagina iniziale o tasto destro sul database: tabelle scelte con numero di righe, ordine di inserimento calcolato dalle chiavi esterne (padri prima dei figli)
- Un generatore per colonna proposto da nome e tipo: nomi, cognomi, email coerenti con il nome, telefoni, città, indirizzi, CAP, paesi, aziende, URL, IP, UUID, parole e frasi, interi e decimali con intervallo, date e orari, sì/no, valori ENUM, modelli (`P-######`), JSON, binari, sequenze, valori fissi, espressioni SQL; dati italiani o inglesi, % di NULL
- Chiavi esterne riempite con valori esistenti della tabella padre, colonne e chiavi composte uniche senza duplicati (anche rispetto alle righe già presenti), lunghezze e tipi rispettati; AUTO_INCREMENT, DEFAULT e colonne generate lasciati al server
- Stesso seme, stessi dati; anteprima; **Genera script** (INSERT a blocchi) o **Genera e inserisci** a blocchi con avanzamento e interruzione, eventualmente svuotando prima (DELETE o TRUNCATE)

**Documentazione del database**
- HTML in pagina unica (indice laterale, riepilogo, diagramma delle relazioni, tema chiaro/scuro e stampa) o Markdown
- Tabelle con colonne (chiavi, tipo, NULL, default, extra, commenti), indici, chiavi esterne in entrambe le direzioni («Riferita da»), vincoli CHECK, trigger e CREATE TABLE facoltativo; viste, procedure, funzioni ed eventi; scelta delle tabelle e delle sezioni, anteprima, salva

**Ricerca nel database**
- Un testo in nomi di oggetti, codice (viste, procedure, funzioni, trigger, eventi), commenti e dati, su un database o su tutti; maiuscole/minuscole e parola intera
- Risultati raggruppati per tipo con il testo trovato evidenziato e la riga del codice; doppio clic apre l'oggetto nell'editor sul punto trovato (o la tabella nel designer)
- Nei dati: colonne di testo (e numeriche se il testo è un numero), valore esatto o «contiene», righe per tabella, tabelle troppo grandi saltabili, avanzamento e interruzione; «Apri query» prepara la SELECT con le stesse condizioni

**Log del server**
- **Errori**: da performance_schema.error_log (MySQL 8), dal file indicato da log_error (diretto se il server è su questo computer, altrimenti LOAD_FILE) o dal journal di systemd (MariaDB su Ubuntu); livelli Errori/Avvisi/Note/Sistema, codici e componenti, righe su più linee riunite
- **Query lente** e **Log generale**: dalla tabella (mysql.slow_log, mysql.general_log) o dal file; attiva/disattiva, uscita anche su tabella con un clic, svuota, filtro, aggiornamento ogni 5 s, doppio clic apre l'istruzione nell'editor; quando un file non è leggibile viene spiegato perché

**Copia database**
- Strumenti › Copia database, pagina iniziale o tasto destro sul database o sulla connessione: **più database in una volta** (stesso nome o con suffisso), destinazione su qualsiasi connessione, nome del nuovo database, struttura/dati/routine, scelta delle tabelle, solo le prime N righe per tabella, DEFINER rimovibile; se la destinazione esiste: annulla, sostituisci o copia dentro
- Usa il dump e il ripristino dell'app tramite un file temporaneo compresso: provata MariaDB 10.11 → MariaDB 11.4, → MySQL 8.4 e sullo stesso server

**Aggiornamenti**
- All'avvio (al massimo ogni 12 ore, disattivabile) l'app legge l'ultima release su GitHub: se è più recente compare una barra sotto la toolbar e il numero di versione nella barra di stato diventa verde
- «Novità e aggiornamento…» mostra le note della release; **Aggiorna ora** scarica il file adatto: l'AppImage viene sostituito e l'app si riavvia con le schede aperte; il .deb viene installato con `pkexec apt-get` (chiede la password), altrimenti si apre l'installatore di sistema. «Salta questa versione» o «Più tardi». Controllo manuale da Strumenti › Controlla aggiornamenti o dal numero di versione

**Lingua**
- Interfaccia in italiano o inglese: globo in fondo alla toolbar; la finestra si ricarica tenendo schede e connessioni aperte. Alla prima apertura segue la lingua del sistema

**Profiler, monitor, utenti**
- **Profila** (Ctrl+Maiusc+P) l'istruzione sotto il cursore: tempo, fasi di esecuzione (SHOW PROFILE), contatori di sessione con spiegazione, piano reale (ANALYZE FORMAT=JSON su MariaDB, EXPLAIN ANALYZE su MySQL) con righe stimate/reali e tempi per tabella, consigli (join senza indice, scansioni complete, tabelle temporanee su disco, statistiche vecchie)
- **Monitor sessioni** (tasto destro sulla connessione): processi in tempo reale con durata, stato e query, termina query o connessione; indicatori e grafici di query/s, thread, connessioni, scritture, rete, hit ratio del buffer pool, query lente; aggiornamento 1-10 s, pausa
- **Utenti e privilegi**: account, nuova password, crea/elimina, privilegi per livello (globali, database, tabella, routine) a caselle, GRANT OPTION, anteprima GRANT/REVOKE minimi (password mascherate)

**Assistente AI (Claude)**
- Pulsante «Assistente AI» nella toolbar o nella pagina iniziale: pannello accanto all'editor SQL
- Domande in linguaggio naturale → SQL sul database del documento (lo schema è incluso), azioni rapide Spiega la query, Correggi l'errore (con l'errore del server), Ottimizza (con piano/profilo)
- Blocchi SQL con Inserisci, Sostituisci (annullabile) e Copia: nulla viene eseguito senza di te
- Contesto scelto da te: script dell'editor, prime righe del risultato solo se attivate; consenso esplicito al primo uso
- Chiave API nel portachiavi di sistema, oppure le credenziali di sistema (ANTHROPIC_API_KEY, `ant auth login`); modello (Claude Opus 5.5 predefinito, Sonnet 5.5, Haiku 5.5) ed effort configurabili; risposte in streaming interrompibili

**Tema chiaro e scuro**
- Interruttore in fondo alla toolbar: Chiaro, Scuro o Sistema (segue il desktop); la scelta viene ricordata
- Editor SQL, griglie, designer, diagrammi e finestre seguono il tema (gli export dei diagrammi restano chiari)

**Filtri ed export**
- Filtro testuale su tutte le colonne e filtri per valore dal menu contestuale (Filtra per / Escludi)
- Export **CSV** (separatore, intestazioni, BOM per Excel, NULL), **Excel .xlsx**, **JSON**, **SQL INSERT**
- Righe mostrate (con filtri) oppure tutte le righe rieseguendo la query in streaming; dall'Explorer «Esporta dati…» per l'intera tabella

![Autocompletamento sugli alias ed errori](docs/screenshot-2.png)

![Modifica dati in griglia](docs/screenshot-4.png)

![Export](docs/screenshot-5.png)

![Designer tabelle](docs/screenshot-6.png)

![Diagramma ER](docs/screenshot-7.png)

![Query Builder](docs/screenshot-8.png)

![Tema scuro](docs/screenshot-9.png)

![Confronto schema](docs/screenshot-10.png)

![Confronto dati](docs/screenshot-11.png)

![Import guidato](docs/screenshot-12.png)

![Monitor sessioni](docs/screenshot-13.png)

![Profiler](docs/screenshot-14.png)

![Utenti e privilegi](docs/screenshot-15.png)

![Assistente AI](docs/screenshot-17.png)

![Partizioni nel designer](docs/screenshot-18.png)

![Formattatore SQL](docs/screenshot-19.png)

![Editor di procedure](docs/screenshot-20.png)

![Cronologia query](docs/screenshot-21.png)

![Manutenzione tabelle](docs/screenshot-22.png)

![Snippet SQL](docs/screenshot-23.png)

![Piano di esecuzione](docs/screenshot-3.png)

![Prestazioni: consigli sul server](docs/screenshot-24.png)

![Query pesanti](docs/screenshot-25.png)

![Ottimizza query](docs/screenshot-26.png)

![Indici](docs/screenshot-27.png)

![Processi](docs/screenshot-28.png)

![Blocchi](docs/screenshot-29.png)

![Dati di test](docs/screenshot-30.png)

![Documentazione del database](docs/screenshot-31.png)

![Interfaccia in inglese](docs/screenshot-32.png)

![Ricerca nel database](docs/screenshot-34.png)

![Log delle query lente](docs/screenshot-35.png)

![Log degli errori](docs/screenshot-36.png)

![Copia database](docs/screenshot-37.png)

![Aggiornamento disponibile](docs/screenshot-38.png)

## Installazione

Dalle [release](https://github.com/mbulloni/MiB-SQL/releases):

**Debian/Ubuntu (.deb)**: installa dipendenze, voce nel menu, icona e il comando `mib-sql`:

```bash
sudo apt install ./mib-sql_x.y.z_amd64.deb
```

**AppImage** (qualsiasi distribuzione):

```bash
chmod +x MiB-SQL-*.AppImage
./MiB-SQL-*.AppImage
```

Su Ubuntu 24.04 serve `libfuse2t64` per avviare le AppImage.

Dalla v1.4.1 l'accelerazione grafica è spenta: con alcuni driver (macchine virtuali, nouveau, Intel datati) la finestra restava nera. Per riattivarla: `./MiB-SQL-*.AppImage --enable-gpu` (o `MIBSQL_ENABLE_GPU=1`). Con la v1.4.0 la finestra nera si evita con `--disable-gpu`.

## Scorciatoie

| Tasto | Azione |
|---|---|
| F5 / Ctrl+Maiusc+Invio | Esegui script o selezione |
| Ctrl+Invio | Esegui istruzione corrente |
| Ctrl+E | Piano di esecuzione (`EXPLAIN EXTENDED`) |
| Ctrl+Maiusc+P | Profila l'istruzione corrente |
| Maiusc+F5 | Interrompi |
| Ctrl+Maiusc+F | Formatta script o selezione |
| Ctrl+Invio (Ottimizza query) | Analizza la query |
| Ctrl+Maiusc+D | Cerca nel database |
| prefisso + Tab | Inserisci uno snippet |
| F5 / Ctrl+S (editor oggetti) | Applica la definizione al server |
| Ctrl+N / Ctrl+O / Ctrl+S / Ctrl+W | Nuovo, apri, salva, chiudi documento |
| Ctrl+Maiusc+N | Nuova connessione (fuori dalla griglia) |
| Ctrl+Tab | Documento successivo |
| F2 / Invio | Modifica cella (Maiusc+Invio: visualizzatore) |
| Ctrl+Maiusc+N | Imposta NULL (in griglia) |
| Canc | Elimina/ripristina righe selezionate |

## Sviluppo

```bash
npm install
npm run dev        # Vite (porta 5174) + Electron
npm test           # splitter, formattatore, griglia, export, designer, ER, query builder, confronto, import, assistente, editor oggetti,
                   # consigli, indici, analisi query, processi e deadlock, dati di test, documentazione, traduzioni
node scripts/i18n-keys.mjs   # testi da tradurre mancanti in locales/en.json
npm run typecheck
npm run dist       # AppImage e .deb in release/ (npm run dist:deb solo .deb)
```

Database di prova: `scripts/demo.sql` crea `mibsql_demo` (e `mibsql_demo2`, che `scripts/demo2.sql` riempie come copia modificata per i confronti) (clienti, prodotti, 20.000 ordini, vista, funzione, procedura, trigger, evento) e l'utente `mibsql`/`mibsql` con permessi solo su quel database.

```bash
mysql -u root -p < scripts/demo.sql
```

## Roadmap

Completata: le otto fasi previste (connessioni ed editor, griglia e modifica dati, designer, ER, confronto, backup/import, profiler/monitor/utenti) più Query Builder, tema scuro, partizioni, confronto dati a memoria costante, pacchetto .deb e assistente AI; in v1.2 formattatore, cronologia, snippet, editor di oggetti e manutenzione tabelle; in v1.3 prestazioni, processi, dati di test, documentazione e interfaccia in inglese; in v1.4 ricerca, log del server, copia database e aggiornamenti integrati; in v1.5 Microsoft Fabric Warehouse in sola lettura; in v1.6 dipendenze e rinomina sicura; in v1.6.1 righe e colonne ridimensionabili nei risultati; in v1.6.2 proprietà degli oggetti.


## Limiti noti

- MCP: solo connessioni MariaDB/MySQL (non Fabric/SQL Server/Analysis Services) e solo lettura; serve la password salvata nel portachiavi
- Le modifiche in griglia usano una connessione separata da quella del documento: non vedono le transazioni aperte nello script
- Confronto dati: oltre 200.000 differenze lo script non viene generato (il confronto sì); le colonne spaziali sono escluse; chiavi uguali solo per la collation (es. 'a'/'A' con _ci) risultano una cancellata e una inserita
- Routine e trigger di altri utenti risultano illeggibili senza privilegi sul definer: confronto e backup li segnalano ma non possono copiarli
- Le istruzioni DDL non sono transazionali: se una fallisce a metà, quelle precedenti restano applicate (designer e confronto lo segnalano e ricaricano lo stato dal server)
- Designer: sottopartizioni solo in lettura; colonne spaziali in sola lettura nella griglia
- Formattatore: i corpi di routine, trigger ed eventi ricevono solo le maiuscole delle parole chiave; le espressioni CASE e le liste tra parentesi restano su una riga
- Editor oggetti su MySQL: senza CREATE OR REPLACE la modifica è DROP + CREATE (ripristinata in caso di errore); i privilegi dati alla singola routine vengono riassegnati se l'account può leggere mysql.procs_priv, altrimenti vanno riassegnati a mano; con un DEFINER diverso dal proprio servono i privilegi SET USER/SET_USER_ID
- Prestazioni: Query pesanti e Indici › mai usati richiedono performance_schema (MySQL lo ha attivo, MariaDB no: serve il riavvio) oppure il log delle query lente / userstat; i contatori sono cumulativi dall'avvio del server; i suggerimenti di indice sono euristici, basati su EXPLAIN (stime) e sulla forma della query: «Prova l'indice…» misura il vantaggio reale, ma su tabelle grandi la creazione richiede tempo e la cache calda può falsare i tempi
- Processi: senza il privilegio PROCESS si vedono solo le proprie connessioni e non le transazioni; su MariaDB i lock di metadati sono esatti solo con il plugin METADATA_LOCK_INFO (installabile dalla scheda Blocchi)
- Dipendenze e rinomina: la ricerca dei candidati usa il testo del codice (LIKE) e la conferma è a token: riferimenti costruiti con SQL dinamico (PREPARE/EXECUTE, stringhe) non vengono trovati; le routine di altri definer senza privilegi sono elencate come non leggibili e non aggiornate; colonne generate e vincoli CHECK che usano la colonna vanno verificati dopo la rinomina; rinomina di procedure e funzioni non disponibile (solo dipendenze)
- Dati di test: nello script (non inserito) le chiavi esterne usano solo i valori già presenti nel database
- Log: su server remoti senza tabelle di log né privilegio FILE i file non sono leggibili (l'app propone l'uscita su tabella); il journal di systemd è letto solo per server su questo computer
- Ricerca nei dati: legge ogni tabella per intero (LIKE '%…%'): su database molto grandi usare «salta tabelle oltre»
- Aggiornamenti: l'AppImage deve stare in una cartella scrivibile; il .deb richiede pkexec (polkit) per l'installazione automatica
- Lingua: i messaggi del server MariaDB/MySQL restano nella lingua configurata sul server (lc_messages)
- Assistente AI: richiede una chiave API Anthropic (a pagamento); la conversazione resta solo per la sessione
- Microsoft Fabric / SQL Server: solo explorer, editor, risultati, export, cronologia, snippet e assistente; designer, ER, Query Builder, confronto, backup, prestazioni, processi e gli altri strumenti restano per MariaDB/MySQL; nessuna modifica dei dati in griglia, piano di esecuzione o profilo
- Fabric: i DECIMAL oltre 15 cifre significative perdono precisione (il driver li legge come numeri); `datetimeoffset` è mostrato in UTC; il blocco di sola lettura è a parole chiave (rifiuta anche EXEC di procedure che leggono soltanto) e non sostituisce i permessi del workspace
- Fabric: l'accesso Entra usa di default il client pubblico di Azure CLI; se l'azienda lo blocca serve un'app registrata (scheda Avanzate). Provato contro SQL Server 2022 in Docker e con l'avvio reale dell'accesso Microsoft, **non ancora su un warehouse Fabric vero**

## Licenza

MIT
