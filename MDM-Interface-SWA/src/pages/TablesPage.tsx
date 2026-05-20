import { useEffect, useRef, useState } from 'react';
import type { Environment, TableEntity } from '../types';
import { extractJson, sendMessage } from '../agentService';

const MIGRATION_LABELS: Record<number, string> = {
  745940000: 'Entity',
  745940001: 'Many-to-Many',
};

const GridIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="7" height="7" />
    <rect x="14" y="3" width="7" height="7" />
    <rect x="14" y="14" width="7" height="7" />
    <rect x="3" y="14" width="7" height="7" />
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

interface TablesPageProps {
  sourceEnv: Environment;
  destinationEnv: Environment;
  allTables: TableEntity[];
  selectedTables: TableEntity[];
  onTablesLoaded: (tables: TableEntity[]) => void;
  onSelectionChange: (tables: TableEntity[]) => void;
  onBack: () => void;
  onNext: () => void;
}

export function TablesPage({
  sourceEnv,
  destinationEnv,
  allTables,
  selectedTables,
  onTablesLoaded,
  onSelectionChange,
  onBack,
  onNext,
}: TablesPageProps) {
  const [loading, setLoading] = useState(allTables.length === 0);
  const [error, setError] = useState<string | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  // Keep "select all" checkbox in sync with selection state
  useEffect(() => {
    const el = selectAllRef.current;
    if (!el) return;
    const total = allTables.length;
    const sel = selectedTables.length;
    el.checked = total > 0 && sel === total;
    el.indeterminate = sel > 0 && sel < total;
  }, [selectedTables, allTables]);

  // Fetch tables on mount if not already loaded
  useEffect(() => {
    if (allTables.length > 0) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    sendMessage(`Get tables from ${destinationEnv.envURL}`)
      .then((res) => {
        if (cancelled) return;
        const raw = extractJson<TableEntity[]>(res);
        const sorted = [...raw].sort(
          (a, b) =>
            a.abs_importorder - b.abs_importorder ||
            a.abs_entityname.localeCompare(b.abs_entityname),
        );
        onTablesLoaded(sorted);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isSelected = (t: TableEntity) =>
    selectedTables.some((s) => s.abs_entitylogicalname === t.abs_entitylogicalname);

  const toggleRow = (t: TableEntity) => {
    if (isSelected(t)) {
      onSelectionChange(
        selectedTables.filter((s) => s.abs_entitylogicalname !== t.abs_entitylogicalname),
      );
    } else {
      onSelectionChange([...selectedTables, t]);
    }
  };

  const toggleAll = (checked: boolean) => {
    onSelectionChange(checked ? [...allTables] : []);
  };

  return (
    <div className="page-card">
      <div className="pg-head">
        <div className="pg-icon-wrap">
          <GridIcon />
        </div>
        <h1 className="pg-title">Select Tables</h1>
        <p className="pg-desc">
          Choose the entities to include in the operation. Tables are ordered by import sequence.
        </p>
      </div>

      {/* Source / Destination summary */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        <div className="info-tile" style={{ flex: 1, minWidth: 200, marginBottom: 0 }}>
          <div className="info-tile-label">Source</div>
          <div className="info-tile-text">{sourceEnv.envDisplayName}</div>
          <div style={{ fontSize: '.78rem', color: 'var(--c-text-2)', marginTop: 2 }}>{sourceEnv.envURL}</div>
        </div>
        <div className="info-tile" style={{ flex: 1, minWidth: 200, marginBottom: 0 }}>
          <div className="info-tile-label">Destination</div>
          <div className="info-tile-text">{destinationEnv.envDisplayName}</div>
          <div style={{ fontSize: '.78rem', color: 'var(--c-text-2)', marginTop: 2 }}>{destinationEnv.envURL}</div>
        </div>
      </div>

      {loading && (
        <div className="loading-box">
          <div className="spinner" />
          <span className="loading-msg">
            Loading entities from {destinationEnv.envDisplayName}…
          </span>
        </div>
      )}

      {error && (
        <div className="alert alert-error">
          <ErrorIcon />
          {error}
        </div>
      )}

      {!loading && !error && allTables.length === 0 && (
        <div className="empty-state">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
          </svg>
          <p>No tables found for {destinationEnv.envDisplayName}.</p>
        </div>
      )}

      {!loading && !error && allTables.length > 0 && (
        <>
          <div className="tbl-toolbar">
            <label>
              <input
                ref={selectAllRef}
                type="checkbox"
                className="chk"
                onChange={(e) => toggleAll(e.target.checked)}
              />
              Select all
            </label>
            <span className="tbl-count">
              {selectedTables.length} of {allTables.length} selected
            </span>
          </div>

          <div className="tbl-wrap">
            <div className="tbl-scroll">
              <table>
                <thead>
                  <tr>
                    <th className="chk-cell" />
                    <th>Import Sequence</th>
                    <th>Name</th>
                    <th>Logical Name</th>
                    <th>Type</th>
                  </tr>
                </thead>
                <tbody>
                  {allTables.map((t) => (
                    <tr
                      key={t.abs_entitylogicalname}
                      className={isSelected(t) ? 'row-sel' : ''}
                      onClick={() => toggleRow(t)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td
                        className="chk-cell"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          className="chk"
                          checked={isSelected(t)}
                          onChange={() => toggleRow(t)}
                        />
                      </td>
                      <td>{t.abs_importorder}</td>
                      <td>
                        <strong>{t.abs_entityname}</strong>
                      </td>
                      <td
                        style={{
                          color: 'var(--c-text-2)',
                          fontFamily: 'monospace',
                          fontSize: '.82rem',
                        }}
                      >
                        {t.abs_entitylogicalname}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            t.abs_migrationtype === 745940001
                              ? 'badge-m2m'
                              : 'badge-entity'
                          }`}
                        >
                          {MIGRATION_LABELS[t.abs_migrationtype] ??
                            String(t.abs_migrationtype)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <div className="nav-bar">
        <button className="btn btn-ghost" onClick={onBack}>
          <ChevronLeft />
          Back
        </button>
        <div className="nav-right">
          <button
            className="btn btn-primary btn-lg"
            disabled={selectedTables.length === 0}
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
