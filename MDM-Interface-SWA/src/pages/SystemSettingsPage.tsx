import { useState } from 'react';
import type { Environment, SystemSettings } from '../types';
import { sendMessage } from '../agentService';

const EditIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
  </svg>
);

const CheckIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const XIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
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

interface SystemSettingsPageProps {
  environment: Environment;
  settings: SystemSettings;
  onSettingsChange: (s: SystemSettings) => void;
  onBack: () => void;
  onDone: () => void;
}

export function SystemSettingsPage({
  environment,
  settings,
  onSettingsChange,
  onBack,
  onDone,
}: SystemSettingsPageProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasValue =
    settings.maxFileSize !== undefined || settings.enableUCI !== undefined;

  const handleApply = async () => {
    setLoading(true);
    setResult(null);
    setError(null);

    try {
      const parts: string[] = [];
      if (settings.maxFileSize !== undefined) {
        parts.push(`maxfilesize:${settings.maxFileSize}`);
      }
      if (settings.enableUCI !== undefined) {
        parts.push(`enableuci:${settings.enableUCI ? 'true' : 'false'}`);
      }
      const msg = `Update system settings for ${environment.envURL} ${parts.join(' ')}`;
      const response = await sendMessage(msg);
      setResult(response);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page-card">
      <div className="pg-head">
        <div className="pg-icon-wrap">
          <EditIcon />
        </div>
        <h1 className="pg-title">System Settings</h1>
        <p className="pg-desc">
          Configure settings for{' '}
          <strong>{environment.envDisplayName}</strong>. Fill in at least one
          field then click <em>Apply Settings</em>.
        </p>
      </div>

      {/* Target environment tile */}
      <div className="info-tile">
        <div className="info-tile-label">Target Environment</div>
        <div className="info-tile-text">{environment.envDisplayName}</div>
        <div style={{ fontSize: '.8rem', color: 'var(--c-text-2)', marginTop: 3 }}>
          {environment.envURL}
        </div>
      </div>

      {/* Maximum file size */}
      <div className="form-group">
        <label className="form-label">Maximum File Size Allowed (KB)</label>
        <input
          type="number"
          className="form-inp"
          placeholder="e.g. 5120"
          min={0}
          step={1}
          disabled={loading || result !== null}
          value={settings.maxFileSize ?? ''}
          onChange={(e) => {
            const val =
              e.target.value === ''
                ? undefined
                : Math.max(0, Math.trunc(Number(e.target.value)));
            onSettingsChange({ ...settings, maxFileSize: val });
          }}
        />
      </div>

      {/* Enable UCI */}
      <div className="form-group">
        <label className="form-label">Enable UCI</label>
        <div className="radio-row">
          <div className="radio-card">
            <input
              type="radio"
              id="uci-yes"
              name="enableUCI"
              disabled={loading || result !== null}
              checked={settings.enableUCI === true}
              onChange={() => onSettingsChange({ ...settings, enableUCI: true })}
            />
            <label htmlFor="uci-yes" className="radio-lbl">
              <CheckIcon />
              Yes
            </label>
          </div>

          <div className="radio-card">
            <input
              type="radio"
              id="uci-no"
              name="enableUCI"
              disabled={loading || result !== null}
              checked={settings.enableUCI === false}
              onChange={() => onSettingsChange({ ...settings, enableUCI: false })}
            />
            <label htmlFor="uci-no" className="radio-lbl">
              <XIcon />
              No
            </label>
          </div>

          {settings.enableUCI !== undefined && !loading && result === null && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => onSettingsChange({ ...settings, enableUCI: undefined })}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="alert alert-error">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" />
          </svg>
          {error}
        </div>
      )}

      {/* Success banner */}
      {result && (
        <div className="alert alert-success">
          <CheckIcon />
          {result}
        </div>
      )}

      <div className="nav-bar">
        <button className="btn btn-ghost" onClick={onBack} disabled={loading}>
          <ChevronLeft />
          Back
        </button>

        <div className="nav-right">
          {result ? (
            <button className="btn btn-primary btn-lg" onClick={onDone}>
              Start New Operation
              <ChevronRight />
            </button>
          ) : (
            <button
              className="btn btn-primary btn-lg"
              disabled={!hasValue || loading}
              onClick={handleApply}
            >
              {loading ? (
                <>
                  <div
                    className="spinner"
                    style={{ width: 16, height: 16, borderWidth: 2 }}
                  />
                  Applying…
                </>
              ) : (
                <>
                  Apply Settings
                  <ChevronRight />
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
