import { useEffect, useState } from 'react';
import type { Environment, Operation } from '../types';
import { extractJson, sendMessage } from '../agentService';

// ---- Flexible response normalisation -----------------------
// Handles whatever shape the agent returns, including:
//   1. Direct array:  [{envName, envDisplayName, envURL}, ...]
//   2. Wrapped array: {environments: [...]}  or  {data: [...]}  etc.
//   3. Different field names: {id, name} instead of {envName, envDisplayName, envURL}
//   4. URL embedded in name: "Dev (trialdev.crm5.dynamics.com)"

type RawEnv = Record<string, string>;

/** Ensure a URL starts with https:// and ends with /  */
function canonicalUrl(raw: string): string {
  let u = raw.trim();
  if (!u) return u;
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  if (!u.endsWith('/')) u += '/';
  return u;
}

/**
 * If the name field contains a parenthetical like "Label (hostname.crm.dynamics.com)"
 * extract the hostname and return { displayName, urlFromName }.
 * Returns null if no parenthetical URL pattern is found.
 */
function splitNameAndUrl(name: string): { displayName: string; urlFromName: string } | null {
  // Match trailing (something.tld) — must contain at least one dot
  const m = name.match(/^(.*?)\s*\(([^)]+\.[^)]+)\)\s*$/);
  if (!m) return null;
  return { displayName: m[1].trim(), urlFromName: m[2].trim() };
}

function normaliseEnvironments(raw: unknown): Environment[] {
  // Unwrap envelope objects (pick the first array-valued property)
  let list: RawEnv[];
  if (Array.isArray(raw)) {
    list = raw as RawEnv[];
  } else if (raw && typeof raw === 'object') {
    const arr = Object.values(raw as Record<string, unknown>).find(Array.isArray);
    list = (arr ?? []) as RawEnv[];
  } else {
    list = [];
  }

  return list.map((item, idx): Environment => {
    // ── envName: prefer explicit id fields ──────────────────
    const envName: string =
      item.envName ?? item.id ?? item.environmentId ?? item.guid ?? `env-${idx}`;

    // ── raw name field ──────────────────────────────────────
    const rawName: string =
      item.envDisplayName ?? item.displayName ?? item.name ??
      item.friendlyName ?? item.label ?? envName;

    // ── envURL: explicit field first, then extract from name ─
    const explicitUrl: string =
      item.envURL ?? item.url ?? item.orgUrl ?? item.environmentUrl ??
      item.instanceUrl ?? item.serviceUrl ?? '';

    let envURL = explicitUrl;
    let envDisplayName = rawName;

    if (!envURL) {
      // Try to extract URL from parenthetical in name, e.g. "Dev (trialdev.crm5.dynamics.com)"
      const split = splitNameAndUrl(rawName);
      if (split) {
        envDisplayName = split.displayName || rawName;
        envURL = split.urlFromName;
      }
    }

    return { envName, envDisplayName, envURL: canonicalUrl(envURL) };
  });
}

const GlobeIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <line x1="2" y1="12" x2="22" y2="12" />
    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
  </svg>
);

const ErrorIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <line x1="15" y1="9" x2="9" y2="15" />
    <line x1="9" y1="9" x2="15" y2="15" />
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

interface EnvironmentPageProps {
  operation: Operation;
  environments: Environment[] | null;
  sourceEnv: Environment | null;
  destinationEnv: Environment | null;
  selectedEnv: Environment | null;
  onEnvironmentsLoaded: (envs: Environment[]) => void;
  onSourceChange: (env: Environment | null) => void;
  onDestinationChange: (env: Environment | null) => void;
  onSelectedEnvChange: (env: Environment | null) => void;
  onBack: () => void;
  onNext: () => void;
}

const isSettingsOp = (op: Operation) => op === 'update-settings';

export function EnvironmentPage({
  operation,
  environments,
  sourceEnv,
  destinationEnv,
  selectedEnv,
  onEnvironmentsLoaded,
  onSourceChange,
  onDestinationChange,
  onSelectedEnvChange,
  onBack,
  onNext,
}: EnvironmentPageProps) {
  const [loading, setLoading] = useState(environments === null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Fetch environments only once; skip if already loaded
    if (environments !== null) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    sendMessage('Get environments')
      .then((response) => {
        if (cancelled) return;
        const raw = extractJson<unknown>(response);
        const envs = normaliseEnvironments(raw);
        onEnvironmentsLoaded(envs);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const envList = environments ?? [];

  const sameEnvSelected =
    !isSettingsOp(operation) &&
    sourceEnv !== null &&
    destinationEnv !== null &&
    sourceEnv.envName === destinationEnv.envName;

  const canProceed = isSettingsOp(operation)
    ? selectedEnv !== null
    : sourceEnv !== null && destinationEnv !== null && !sameEnvSelected;

  return (
    <div className="page-card">
      <div className="pg-head">
        <div className="pg-icon-wrap">
          <GlobeIcon />
        </div>
        <h1 className="pg-title">
          {isSettingsOp(operation) ? 'Select Environment' : 'Select Environments'}
        </h1>
        <p className="pg-desc">
          {isSettingsOp(operation)
            ? 'Choose the environment where system settings will be applied.'
            : 'Choose the source and destination environments for the data operation.'}
        </p>
      </div>

      {loading && (
        <div className="loading-box">
          <div className="spinner" />
          <span className="loading-msg">Fetching environments from your tenant…</span>
        </div>
      )}

      {error && (
        <div className="alert alert-error">
          <ErrorIcon />
          {error}
        </div>
      )}

      {!loading && !error && (
        <>
          {isSettingsOp(operation) ? (
            /* ── Single environment picker ── */
            <div className="form-group">
              <label className="form-label">
                Environment <span className="req">*</span>
              </label>
              <div className="sel-wrap">
                <select
                  className="form-sel"
                  value={selectedEnv?.envName ?? ''}
                  onChange={(e) => {
                    const env = envList.find((x) => x.envName === e.target.value) ?? null;
                    onSelectedEnvChange(env);
                  }}
                >
                  <option value="">— Select environment —</option>
                  {envList.map((env) => (
                    <option key={env.envName} value={env.envName}>
                      {env.envDisplayName} — {env.envURL}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            /* ── Source + Destination pickers ── */
            <>
              <div className="form-group">
                <label className="form-label">
                  Source Environment <span className="req">*</span>
                </label>
                <div className="sel-wrap">
                  <select
                    className="form-sel"
                    value={sourceEnv?.envName ?? ''}
                    onChange={(e) => {
                      const env = envList.find((x) => x.envName === e.target.value) ?? null;
                      onSourceChange(env);
                    }}
                  >
                    <option value="">— Select source —</option>
                    {envList.map((env) => (
                      <option
                        key={env.envName}
                        value={env.envName}
                        disabled={env.envName === destinationEnv?.envName}
                      >
                        {env.envDisplayName} — {env.envURL}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">
                  Destination Environment <span className="req">*</span>
                </label>
                <div className="sel-wrap">
                  <select
                    className="form-sel"
                    value={destinationEnv?.envName ?? ''}
                    onChange={(e) => {
                      const env = envList.find((x) => x.envName === e.target.value) ?? null;
                      onDestinationChange(env);
                    }}
                  >
                    <option value="">— Select destination —</option>
                    {envList.map((env) => (
                      <option
                        key={env.envName}
                        value={env.envName}
                        disabled={env.envName === sourceEnv?.envName}
                      >
                        {env.envDisplayName} — {env.envURL}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {sameEnvSelected && (
                <div className="alert alert-warn">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                    <line x1="12" y1="9" x2="12" y2="13" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                  </svg>
                  Source and Destination environments cannot be the same.
                </div>
              )}
            </>
          )}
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
            disabled={!canProceed || loading}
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
