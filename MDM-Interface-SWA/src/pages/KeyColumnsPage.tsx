import { useEffect, useRef, useState } from 'react';
import type { Environment, KeyColumnInfo, TableEntity } from '../types';
import { extractJson, sendMessage } from '../agentService';

// ── Icons ──────────────────────────────────────────────────
const KeyIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
  </svg>
);

const ErrorIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" />
  </svg>
);

const ChevronLeft = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="15 18 9 12 15 6" />
  </svg>
);

const ChevronRight = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="9 18 15 12 9 6" />
  </svg>
);

// ── Props ──────────────────────────────────────────────────

interface KeyColumnsPageProps {
  sourceEnv: Environment;
  selectedTables: TableEntity[];
  /** Current key column selections: entityLogicalName → selected column logical names */
  keyColumns: Record<string, string[]>;
  /** Cached available columns from a previous fetch: entityLogicalName → KeyColumnInfo[] */
  availableKeyColumns: Record<string, KeyColumnInfo[]>;
  onKeyColumnsChange: (keyColumns: Record<string, string[]>) => void;
  onAvailableKeyColumnsChange: (cols: Record<string, KeyColumnInfo[]>) => void;
  onBack: () => void;
  onNext: () => void;
}

// ── Component ──────────────────────────────────────────────

export function KeyColumnsPage({
  sourceEnv,
  selectedTables,
  keyColumns,
  availableKeyColumns,
  onKeyColumnsChange,
  onAvailableKeyColumnsChange,
  onBack,
  onNext,
}: KeyColumnsPageProps) {
  // Seed local state from the parent cache so previously fetched data
  // is available immediately (no re-fetch when navigating back).
  const [availableColumns, setAvailableColumns] = useState<Record<string, KeyColumnInfo[]>>(availableKeyColumns);

  // Track the latest keyColumns in a ref so the sequential async fetch loop
  // can read and update selections without stale closure issues.
  const keyColumnsRef = useRef(keyColumns);
  useEffect(() => { keyColumnsRef.current = keyColumns; }, [keyColumns]);

  // Many-to-Many entities don't use key columns — skip them entirely.
  const nonM2MTables = selectedTables.filter((t) => t.abs_migrationtype !== 745940001);

  // Only entities that are NOT already in the cache need fetching.
  const unfetched = nonM2MTables.filter((t) => !availableKeyColumns[t.abs_entitylogicalname]);
  const [loadingFor, setLoadingFor] = useState<Set<string>>(new Set(unfetched.map((t) => t.abs_entitylogicalname)));
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Fetch key columns for each selected entity on mount — must be sequential
  // because sendMessage uses a single Direct Line conversation with shared
  // watermark state; concurrent calls would cause all entities to receive
  // the same (last) bot reply.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      for (const t of unfetched) {
        if (cancelled) return;
        const logicalName = t.abs_entitylogicalname;
        try {
          const res = await sendMessage(`Get key columns for ${logicalName} from ${sourceEnv.envURL}`);
          if (cancelled) return;
          const cols = extractJson<KeyColumnInfo[]>(res);
          setAvailableColumns((prev) => {
            const next = { ...prev, [logicalName]: cols };
            // Persist to parent so navigating back won't re-fetch
            onAvailableKeyColumnsChange(next);
            return next;
          });
          // Auto-select all GUID columns as default if nothing is selected yet
          if ((keyColumnsRef.current[logicalName] ?? []).length === 0) {
            const guidCols = cols
              .filter((c) => c.type === 'Uniqueidentifier')
              .map((c) => c.logicalName);
            if (guidCols.length > 0) {
              const updated = { ...keyColumnsRef.current, [logicalName]: guidCols };
              onKeyColumnsChange(updated);
              keyColumnsRef.current = updated;
            }
          }
        } catch (err: unknown) {
          if (!cancelled)
            setErrors((prev) => ({
              ...prev,
              [logicalName]: err instanceof Error ? err.message : String(err),
            }));
        } finally {
          if (!cancelled)
            setLoadingFor((prev) => {
              const next = new Set(prev);
              next.delete(logicalName);
              return next;
            });
        }
      }
    })();

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleColumn = (entityLogicalName: string, colLogicalName: string) => {
    const current = keyColumns[entityLogicalName] ?? [];
    const next = current.includes(colLogicalName)
      ? current.filter((c) => c !== colLogicalName)
      : [...current, colLogicalName];
    onKeyColumnsChange({ ...keyColumns, [entityLogicalName]: next });
  };

  // Next is enabled only when every non-M2M entity has at least one key column selected.
  // M2M entities are excluded — they don't use key columns.
  const allEntitiesHaveKeyColumn = nonM2MTables.every(
    (t) => (keyColumns[t.abs_entitylogicalname] ?? []).length > 0,
  );

  return (
    <div className="page-card">
      <div className="pg-head">
        <div className="pg-icon-wrap">
          <KeyIcon />
        </div>
        <h1 className="pg-title">Select Key Columns</h1>
        <p className="pg-desc">
          Choose one or more columns per table that uniquely identify a record in the destination
          environment. These columns will be used to match existing records and avoid duplicates
          when records exist under different GUIDs.
        </p>
      </div>

      {nonM2MTables.map((t) => {
        const logicalName = t.abs_entitylogicalname;
        const isLoading = loadingFor.has(logicalName);
        const error = errors[logicalName];
        const cols = availableColumns[logicalName] ?? [];
        const selected = keyColumns[logicalName] ?? [];

        return (
          <div key={logicalName} className="entity-section">
            {/* Entity header */}
            <div className="entity-head">
              <span className="entity-tag">{t.abs_entityname}</span>
              <code style={{ fontSize: '.78rem', color: 'var(--c-text-2)' }}>
                {logicalName}
              </code>
            </div>

            {isLoading && (
              <div className="loading-box" style={{ padding: '12px 0' }}>
                <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} />
                <span className="loading-msg" style={{ fontSize: '.85rem' }}>
                  Loading columns…
                </span>
              </div>
            )}

            {error && !isLoading && (
              <div className="alert alert-error">
                <ErrorIcon />
                {error}
              </div>
            )}

            {!isLoading && !error && cols.length === 0 && (
              <div className="empty-state" style={{ paddingTop: 12, paddingBottom: 8 }}>
                <p>No string or key columns found in the FetchXML for this entity.</p>
              </div>
            )}

            {!isLoading && !error && cols.length > 0 && (
              <div className="key-col-list">
                {cols.map((col) => {
                  const isChecked = selected.includes(col.logicalName);
                  return (
                    <label
                      key={col.logicalName}
                      className={`key-col-item${isChecked ? ' key-col-item--selected' : ''}`}
                    >
                      <input
                        type="checkbox"
                        className="chk"
                        checked={isChecked}
                        onChange={() => toggleColumn(logicalName, col.logicalName)}
                      />
                      <span className="key-col-display">{col.displayName}</span>
                      <code className="key-col-logical">{col.logicalName}</code>
                      {col.type === 'Uniqueidentifier' && (
                        <span className="badge badge-entity" style={{ fontSize: '.7rem', padding: '1px 6px' }}>
                          GUID
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            )}

            {/* Validation hint */}
            {!isLoading && !error && cols.length > 0 && selected.length === 0 && (
              <p className="key-col-hint">
                ⚠ Select at least one key column for this table.
              </p>
            )}
            {!isLoading && !error && selected.length > 0 && (
              <p className="key-col-hint key-col-hint--ok">
                ✓ {selected.length} key column{selected.length > 1 ? 's' : ''} selected:{' '}
                <strong>{selected.join(', ')}</strong>
              </p>
            )}
          </div>
        );
      })}

      <div className="nav-bar">
        <button className="btn btn-ghost" onClick={onBack}>
          <ChevronLeft />
          Back
        </button>
        <div className="nav-right">
          <button
            className="btn btn-primary btn-lg"
            disabled={!allEntitiesHaveKeyColumn || loadingFor.size > 0}
            onClick={onNext}
          >
            Next
            <ChevronRight />
          </button>
        </div>
      </div>
    </div>
  );
}
