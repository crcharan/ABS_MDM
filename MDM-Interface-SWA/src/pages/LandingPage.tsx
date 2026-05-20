import type { ReactNode } from 'react';
import type { Operation } from '../types';

const OPERATIONS: {
  value: Operation;
  label: string;
  description: string;
  icon: ReactNode;
  comingSoon?: boolean;
}[] = [
  {
    value: 'initial-sync',
    label: 'Initial data sync',
    description: 'Full data migration from a source environment to a destination environment.',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="17 1 21 5 17 9" /><path d="M3 11V9a4 4 0 0 1 4-4h14" />
        <polyline points="7 23 3 19 7 15" /><path d="M21 13v2a4 4 0 0 1-4 4H3" />
      </svg>
    ),
  },
  {
    value: 'delta-sync',
    label: 'Delta data sync',
    description: 'Synchronise only the records that changed since the last sync operation.',
    comingSoon: true,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
      </svg>
    ),
  },
  {
    value: 'find-difference',
    label: 'Find data difference',
    description: 'Compare records between environments to identify discrepancies without modifying data.',
    comingSoon: true,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
    ),
  },
  {
    value: 'update-settings',
    label: 'Update system settings',
    description: 'Apply configuration and system settings to a target environment.',
    comingSoon: true,
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.07 4.93l-1.41 1.41M4.93 4.93l1.41 1.41M19.07 19.07l-1.41-1.41M4.93 19.07l1.41-1.41M21 12h-2M5 12H3M12 21v-2M12 5V3" />
      </svg>
    ),
  },
];

const WizardIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2L2 7l10 5 10-5-10-5z" />
    <path d="M2 17l10 5 10-5" />
    <path d="M2 12l10 5 10-5" />
  </svg>
);

const ChevronRight = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="9 18 15 12 9 6" />
  </svg>
);

interface LandingPageProps {
  selectedOperation: Operation | null;
  onSelect: (op: Operation) => void;
  onNext: () => void;
}

export function LandingPage({ selectedOperation, onSelect, onNext }: LandingPageProps) {
  return (
    <div className="page-card">
      <div className="pg-head">
        <div className="pg-icon-wrap">
          <WizardIcon />
        </div>
        <h1 className="pg-title">Select an Operation</h1>
        <p className="pg-desc">
          Choose the operation you want to perform. This determines the workflow that follows.
        </p>
      </div>

      <div className="form-group">
        <label className="form-label">
          Operation <span className="req">*</span>
        </label>

        {/* Dropdown selector */}
        <div className="sel-wrap">
          <select
            className="form-sel"
            value={selectedOperation ?? ''}
            onChange={(e) => onSelect(e.target.value as Operation)}
          >
            <option value="" disabled>
              — Select an operation —
            </option>
            {OPERATIONS.map((op) => (
              <option key={op.value} value={op.value} disabled={op.comingSoon}>
                {op.label}{op.comingSoon ? ' — Coming Soon' : ''}
              </option>
            ))}
          </select>
        </div>

        {/* Description hint */}
        {selectedOperation && (
          <div className="alert alert-info" style={{ marginTop: 14 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {OPERATIONS.find((o) => o.value === selectedOperation)?.icon}
              {OPERATIONS.find((o) => o.value === selectedOperation)?.description}
            </span>
          </div>
        )}
      </div>

      {/* Visual operation cards (click-to-select) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
          gap: 12,
          marginBottom: 28,
        }}
      >
        {OPERATIONS.map((op) => {
          const active = selectedOperation === op.value;
          return (
            <button
              key={op.value}
              disabled={op.comingSoon}
              onClick={() => !op.comingSoon && onSelect(op.value)}
              style={{
                background: op.comingSoon
                  ? 'var(--c-row-alt)'
                  : active
                  ? 'linear-gradient(135deg,#eff6ff,#dbeafe)'
                  : 'var(--c-row-alt)',
                border: `1.5px solid ${active && !op.comingSoon ? 'var(--c-primary-mid)' : 'var(--c-border)'}`,
                borderRadius: 'var(--r-md)',
                padding: '14px 16px',
                textAlign: 'left',
                cursor: op.comingSoon ? 'not-allowed' : 'pointer',
                transition: 'all 0.18s ease',
                outline: 'none',
                opacity: op.comingSoon ? 0.55 : 1,
                position: 'relative' as const,
              }}
            >
              {op.comingSoon && (
                <span style={{
                  position: 'absolute',
                  top: 8,
                  right: 8,
                  fontSize: '.65rem',
                  fontWeight: 700,
                  letterSpacing: '.04em',
                  color: '#92400e',
                  background: '#fef3c7',
                  border: '1px solid #fcd34d',
                  borderRadius: 4,
                  padding: '1px 6px',
                  textTransform: 'uppercase' as const,
                }}>
                  Coming Soon
                </span>
              )}
              <span
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  color: active && !op.comingSoon ? 'var(--c-primary-mid)' : 'var(--c-text-2)',
                  marginBottom: 7,
                }}
              >
                {op.icon}
                <strong style={{ fontSize: '.82rem', color: active && !op.comingSoon ? 'var(--c-primary)' : 'var(--c-text)' }}>
                  {op.label}
                </strong>
              </span>
              <p style={{ fontSize: '.76rem', color: 'var(--c-text-2)', lineHeight: 1.4, margin: 0 }}>
                {op.description}
              </p>
            </button>
          );
        })}
      </div>

      <div className="nav-bar">
        <div className="nav-right">
          <button
            className="btn btn-primary btn-lg"
            disabled={!selectedOperation}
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
