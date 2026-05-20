import { useEffect, useState } from 'react';
import type { Environment, Operation, SyncResult, TableEntity } from '../types';
import { extractJson, sendMessage } from '../agentService';

// ── Icons ──────────────────────────────────────────────────
const FileIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="16" y1="13" x2="8" y2="13" />
    <line x1="16" y1="17" x2="8" y2="17" />
    <polyline points="10 9 9 9 8 9" />
  </svg>
);

const CheckCircleIcon = () => (
  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const ErrorIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" />
  </svg>
);

const SmallCheckIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const ChevronLeft = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="15 18 9 12 15 6" />
  </svg>
);

const DownloadIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

// ── Log generation helpers ─────────────────────────────────

/** Escape a value for CSV/log output. Wraps in quotes if it contains commas, quotes, or newlines. */
function csvEscape(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

/**
 * Build the full log file content for all synced entities.
 * Format per entity:
 *   - Entity name + type
 *   - Summary counts
 *   - CSV header row: GUID (primary key), ...data columns, Status[, Error]
 *   - One CSV data row per record with Status and optional Error
 */
function buildLogContent(
  startTime: Date,
  srcEnv: Environment,
  dstEnv: Environment,
  entities: EntityState[],
): string {
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const fmtDate = (d: Date) =>
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ` +
    `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;

  const SEP = '─'.repeat(64);
  const lines: string[] = [];

  lines.push('=== MDM Migration Log ===');
  lines.push(`Start Time       : ${fmtDate(startTime)}`);
  lines.push(`Source Env       : ${srcEnv.envURL}`);
  lines.push(`Destination Env  : ${dstEnv.envURL}`);

  for (const state of entities) {
    const { entity, records, syncResult, syncError } = state;
    const isM2M = entity.abs_migrationtype === 745940001;

    lines.push('');
    lines.push(SEP);
    lines.push(`Entity           : ${entity.abs_entityname}`);
    lines.push(`Logical Name     : ${entity.abs_entitylogicalname}`);
    lines.push(`Type             : ${isM2M ? 'Many-to-Many' : 'Entity'}`);

    if (syncResult) {
      lines.push(`Total Fetched    : ${syncResult.summary.totalFetched}`);
      lines.push(`Total Synced     : ${syncResult.summary.synced}`);
      lines.push(`Total Failed     : ${syncResult.summary.failed}`);
    } else if (syncError) {
      lines.push(`Sync Error       : ${syncError}`);
    } else {
      lines.push('Sync Status      : Not synced');
    }

    lines.push('');

    if (isM2M) {
      // M2M: records contain display names; sync results carry composite GUID keys.
      // Output the composite-key result list as that contains the authoritative status.
      if (syncResult?.results?.length) {
        // Derive FK column names from the records' entity logical name keys (e.g.
        // 'abs_language' → 'abs_languageid', 'abs_country' → 'abs_countryid').
        // These match the actual intersect-entity FK attribute names in Dataverse.
        const recKeys = records.length > 0 ? Object.keys(records[0]) : [];
        const fkCol1 = recKeys[0] ? `${recKeys[0]}id` : 'entity1_id';
        const fkCol2 = recKeys[1] ? `${recKeys[1]}id` : 'entity2_id';
        lines.push(`${fkCol1},${fkCol2},Status,Error`);
        for (const r of syncResult.results) {
          // r.id is "entity1FK_GUID+entity2FK_GUID" — GUIDs never contain '+' so split is safe
          const [guid1 = '', guid2 = ''] = r.id.split('+');
          const status = r.status === 'synced' ? 'Synced' : 'Failed';
          lines.push(`${guid1},${guid2},${status},${csvEscape(r.error ?? '')}`);
        }
      } else if (records.length) {
        // No sync ran yet — just list the display records
        const cols = Object.keys(records[0]);
        lines.push(cols.join(','));
        for (const row of records) {
          lines.push(cols.map((c) => csvEscape(row[c])).join(','));
        }
      }
    } else {
      // Regular entity: match each record to its sync result by primary key GUID
      if (records.length) {
        const primaryKey = `${entity.abs_entitylogicalname}id`;
        const dataCols = getColumns(records, entity.abs_entitylogicalname);

        // Build lookup: recordGUID → sync result
        const resultMap = new Map<string, { status: string; error?: string }>();
        if (syncResult) {
          for (const r of syncResult.results) resultMap.set(r.id, r);
        }

        // Header: GUID first, then data columns, then Status + Error
        lines.push([primaryKey, ...dataCols, 'Status', 'Error'].join(','));

        for (const record of records) {
          const guid = String(record[primaryKey] ?? '');
          const sr = resultMap.get(guid);
          const status = !syncResult
            ? 'Not Synced'
            : sr
              ? sr.status === 'synced' ? 'Synced' : 'Failed'
              : 'Not Synced';
          const error = sr?.status === 'failed' ? (sr.error ?? '') : '';
          const row = [
            csvEscape(guid),
            ...dataCols.map((c) => csvEscape(record[c])),
            status,
            csvEscape(error),
          ];
          lines.push(row.join(','));
        }
      }
    }
  }

  lines.push('');
  lines.push(SEP);
  lines.push('=== End of Log ===');
  return lines.join('\n');
}

/** Trigger a browser download of `content` as a .txt file. */
function triggerLogDownload(
  content: string,
  srcEnv: Environment,
  dstEnv: Environment,
  startTime: Date,
): void {
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const d = startTime;
  const ts =
    `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}` +
    `_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
  const safeName = (s: string) => s.replace(/[^a-zA-Z0-9]/g, '_').replace(/_+/g, '_');
  const filename = `${safeName(srcEnv.envDisplayName)}_${safeName(dstEnv.envDisplayName)}_${ts}.txt`;

  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ── Types ──────────────────────────────────────────────────

type Phase = 'loading' | 'ready' | 'confirming' | 'done';

interface EntityState {
  entity: TableEntity;
  records: Record<string, unknown>[];
  recordsError: string | null;
  syncResult: SyncResult | null;
  syncError: string | null;
}

// ── Helpers ────────────────────────────────────────────────

function buildInfoMessage(
  operation: Operation,
  entity: TableEntity,
  src: Environment,
  dst: Environment,
): string {
  const srcLabel = `${src.envDisplayName} (${src.envURL})`;
  const dstLabel = `${dst.envDisplayName} (${dst.envURL})`;
  switch (operation) {
    case 'initial-sync':
    case 'delta-sync':
      return `Syncing ${entity.abs_entityname} data from ${srcLabel} to ${dstLabel}`;
    case 'find-difference':
      return `Comparing ${entity.abs_entityname} data between ${srcLabel} and ${dstLabel}`;
    default:
      return '';
  }
}

function getConfirmLabel(operation: Operation): string {
  return operation === 'find-difference' ? 'Compare' : 'Sync Data';
}

/**
 * Build dynamic column list from records.
 * Excludes:
 *   - OData annotation keys (start with @)
 *   - The primary key field ({entityLogicalName}id), e.g. abs_cityid
 *   - Any _xxx_value GUID lookup fields that slipped through (start with _ end with _value)
 */
function getColumns(records: Record<string, unknown>[], entityLogicalName: string): string[] {
  if (!records.length) return [];
  const primaryKey = `${entityLogicalName}id`;
  const keys = new Set<string>();
  records.forEach((r) => {
    Object.keys(r).forEach((k) => {
      if (k.startsWith('@')) return;
      if (k === primaryKey) return;
      if (k.startsWith('_') && k.endsWith('_value')) return;
      keys.add(k);
    });
  });
  return Array.from(keys);
}

function formatCell(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  return String(val);
}

// ── Component ──────────────────────────────────────────────

interface ReviewPageProps {
  operation: Operation;
  sourceEnv: Environment;
  destinationEnv: Environment;
  selectedTables: TableEntity[];
  /** entityLogicalName → selected key column logical names (for sync operations) */
  keyColumns?: Record<string, string[]>;
  onBack: () => void;
  onStartOver: () => void;
}

export function ReviewPage({
  operation,
  sourceEnv,
  destinationEnv,
  selectedTables,
  keyColumns,
  onBack,
  onStartOver,
}: ReviewPageProps) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [entities, setEntities] = useState<EntityState[]>([]);
  const [syncStartTime, setSyncStartTime] = useState<Date | null>(null);

  // ── Fetch records on mount ──────────────────────────────
  useEffect(() => {
    let cancelled = false;

    const initial: EntityState[] = selectedTables.map((t) => ({
      entity: t,
      records: [],
      recordsError: null,
      syncResult: null,
      syncError: null,
    }));
    setEntities(initial);

    (async () => {
      const states = initial.map((s) => ({ ...s }));
      for (let i = 0; i < selectedTables.length; i++) {
        if (cancelled) return;
        const t = selectedTables[i];
        try {
          // M2M entities have a dedicated method that resolves relationship metadata
          // correctly without needing the migration config type check.
          const recordsMsg = t.abs_migrationtype === 745940001
            ? `Get many-to-many records for ${t.abs_entitylogicalname} from ${sourceEnv.envURL}`
            : `Get records for ${t.abs_entitylogicalname} from ${sourceEnv.envURL}`;
          const res = await sendMessage(recordsMsg);
          const records = extractJson<Record<string, unknown>[]>(res);
          states[i] = { ...states[i], records, recordsError: null };
        } catch (err: unknown) {
          states[i] = {
            ...states[i],
            recordsError: err instanceof Error ? err.message : String(err),
          };
        }
        if (!cancelled) setEntities([...states]);
      }
      if (!cancelled) setPhase('ready');
    })();

    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Confirm handler ────────────────────────────────────
  const handleConfirm = async () => {
    setSyncStartTime(new Date());
    setPhase('confirming');
    const states = entities.map((e) => ({ ...e }));

    for (let i = 0; i < states.length; i++) {
      const { entity } = states[i];
      try {
        const res = await sendMessage(
          (() => {
            const kc = keyColumns?.[entity.abs_entitylogicalname] ?? [];
            const kcPart = kc.length > 0
              ? ` with key columns ${kc.join(',')}`
              : '';
            return `Create records for ${entity.abs_entitylogicalname} from ${sourceEnv.envURL} to ${destinationEnv.envURL}${kcPart}`;
          })()
        );
        const result = extractJson<SyncResult>(res);
        states[i] = { ...states[i], syncResult: result, syncError: null };
      } catch (err: unknown) {
        states[i] = {
          ...states[i],
          syncError: err instanceof Error ? err.message : String(err),
        };
      }
      setEntities([...states]);
    }

    setPhase('done');
  };

  // ── Done / results screen ──────────────────────────────
  if (phase === 'done') {
    const totalSynced = entities.reduce(
      (s, e) => s + (e.syncResult?.summary.synced ?? 0),
      0,
    );
    const totalFailed = entities.reduce(
      (s, e) => s + (e.syncResult?.summary.failed ?? 0),
      0,
    );

    return (
      <div className="page-card">
        <div className="success-screen">
          <div className="success-icon">
            <CheckCircleIcon />
          </div>
          <h2 className="success-title">Operation Complete</h2>
          <p className="success-sub">
            All selected entities have been processed successfully.
          </p>
        </div>

        <div className="result-grid">
          <div className="result-stat s-info">
            <div className="result-stat-num">{entities.length}</div>
            <div className="result-stat-lbl">Entities</div>
          </div>
          <div className="result-stat s-ok">
            <div className="result-stat-num">{totalSynced}</div>
            <div className="result-stat-lbl">Synced</div>
          </div>
          {totalFailed > 0 && (
            <div className="result-stat s-err">
              <div className="result-stat-num">{totalFailed}</div>
              <div className="result-stat-lbl">Failed</div>
            </div>
          )}
        </div>

        <div className="divider" />

        {entities.map((e) => (
          <div key={e.entity.abs_entitylogicalname} className="entity-section">
            <div className="entity-head">
              <span className="entity-tag">{e.entity.abs_entityname}</span>
              <code style={{ fontSize: '.78rem', color: 'var(--c-text-2)' }}>
                {e.entity.abs_entitylogicalname}
              </code>
            </div>

            {e.syncResult && (
              <>
                <div
                  className={`result-msg${e.syncResult.summary.failed > 0 ? ' result-msg-err' : ''}`}
                >
                  <SmallCheckIcon />
                  {e.syncResult.content?.[0]?.text ??
                    `${e.syncResult.summary.synced} records synced, ${e.syncResult.summary.failed} failed`}
                </div>
                <div className="result-grid" style={{ marginTop: 10 }}>
                  <div className="result-stat s-info">
                    <div className="result-stat-num">
                      {e.syncResult.summary.totalFetched}
                    </div>
                    <div className="result-stat-lbl">Fetched</div>
                  </div>
                  <div className="result-stat s-ok">
                    <div className="result-stat-num">
                      {e.syncResult.summary.synced}
                    </div>
                    <div className="result-stat-lbl">Synced</div>
                  </div>
                  {e.syncResult.summary.failed > 0 && (
                    <div className="result-stat s-err">
                      <div className="result-stat-num">
                        {e.syncResult.summary.failed}
                      </div>
                      <div className="result-stat-lbl">Failed</div>
                    </div>
                  )}
                </div>
              </>
            )}

            {e.syncError && (
              <div className="alert alert-error" style={{ marginTop: 8 }}>
                <ErrorIcon />
                {e.syncError}
              </div>
            )}
          </div>
        ))}

        <div className="nav-bar">
          <div className="nav-right">
            {syncStartTime && (
              <button
                className="btn btn-ghost btn-lg"
                onClick={() =>
                  triggerLogDownload(
                    buildLogContent(syncStartTime, sourceEnv, destinationEnv, entities),
                    sourceEnv,
                    destinationEnv,
                    syncStartTime,
                  )
                }
              >
                <DownloadIcon />
                Download Log
              </button>
            )}
            <button className="btn btn-primary btn-lg" onClick={onStartOver}>
              Start New Operation
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Loading / ready / confirming ───────────────────────
  const allHaveNoRecords =
    phase === 'ready' &&
    entities.every((e) => e.records.length === 0 && !e.recordsError);

  return (
    <div className="page-card">
      <div className="pg-head">
        <div className="pg-icon-wrap">
          <FileIcon />
        </div>
        <h1 className="pg-title">Review &amp; Confirm</h1>
        <p className="pg-desc">
          Review the data below and confirm to proceed with the operation.
        </p>
      </div>

      {phase === 'loading' && (
        <div className="loading-box">
          <div className="spinner" />
          <span className="loading-msg">
            Fetching records from {sourceEnv.envDisplayName}…
          </span>
        </div>
      )}

      {(phase === 'ready' || phase === 'confirming') && (
        <>
          {entities.map((e) => (
            <div key={e.entity.abs_entitylogicalname} className="entity-section">
              {/* Operation description tile */}
              <div className="info-tile">
                <div className="info-tile-label">{e.entity.abs_entityname}</div>
                <div className="info-tile-text">
                  {buildInfoMessage(operation, e.entity, sourceEnv, destinationEnv)}
                </div>
              </div>

              {/* Error fetching records */}
              {e.recordsError && (
                <div className="alert alert-error">
                  <ErrorIcon />
                  Failed to load records: {e.recordsError}
                </div>
              )}

              {/* Records table (dynamic columns) */}
              {e.records.length > 0 &&
                (() => {
                  const cols = getColumns(e.records, e.entity.abs_entitylogicalname);
                  return (
                    <div className="tbl-wrap" style={{ marginTop: 12 }}>
                      <div className="tbl-scroll">
                        <table>
                          <thead>
                            <tr>
                              {cols.map((c) => (
                                <th key={c}>{c}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {e.records.map((row, ri) => (
                              <tr key={ri}>
                                {cols.map((c) => (
                                  <td
                                    key={c}
                                    style={{
                                      maxWidth: 220,
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                    }}
                                    title={formatCell(row[c])}
                                  >
                                    {formatCell(row[c])}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div style={{ textAlign: 'right', fontSize: '.72rem', color: 'var(--c-text-3)', marginTop: 5 }}>
                        {e.records.length} record{e.records.length !== 1 ? 's' : ''}
                      </div>
                    </div>
                  );
                })()}

              {/* Empty state when no records returned */}
              {e.records.length === 0 && !e.recordsError && (
                <div className="empty-state" style={{ paddingTop: 16, paddingBottom: 8 }}>
                  <p>No records found for {e.entity.abs_entityname}.</p>
                </div>
              )}

              {/* Inline sync result (during confirming phase) */}
              {e.syncResult && (
                <div className="result-msg" style={{ marginTop: 10 }}>
                  <SmallCheckIcon />
                  {e.syncResult.content?.[0]?.text ??
                    `${e.syncResult.summary.synced} synced, ${e.syncResult.summary.failed} failed`}
                </div>
              )}
              {e.syncError && (
                <div className="alert alert-error" style={{ marginTop: 8 }}>
                  <ErrorIcon />
                  {e.syncError}
                </div>
              )}
            </div>
          ))}
        </>
      )}

      {/* Nav bar — visible only while not loading or done */}
      {phase !== 'loading' && (
        <div className="nav-bar">
          <button
            className="btn btn-ghost"
            onClick={onBack}
            disabled={phase === 'confirming'}
          >
            <ChevronLeft />
            Back
          </button>

          <div className="nav-right">
            <button
              className="btn btn-success btn-lg"
              disabled={phase === 'confirming' || allHaveNoRecords}
              onClick={handleConfirm}
            >
              {phase === 'confirming' ? (
                <>
                  <div
                    className="spinner"
                    style={{ width: 16, height: 16, borderWidth: 2 }}
                  />
                  Processing…
                </>
              ) : (
                <>
                  {getConfirmLabel(operation)}
                  <SmallCheckIcon />
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
