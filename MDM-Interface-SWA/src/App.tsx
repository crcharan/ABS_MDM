import { useCallback, useEffect, useState } from 'react';
import type { Environment, KeyColumnInfo, Operation, Page, SystemSettings, TableEntity, WizardState } from './types';
import { resetConversation } from './agentService';
import { checkAuth } from './authService';
import type { AuthStatus } from './authService';
import { Header } from './components/Header';
import { Stepper } from './components/Stepper';
import { LandingPage } from './pages/LandingPage';
import { EnvironmentPage } from './pages/EnvironmentPage';
import { TablesPage } from './pages/TablesPage';
import { KeyColumnsPage } from './pages/KeyColumnsPage';
import { SystemSettingsPage } from './pages/SystemSettingsPage';
import { ReviewPage } from './pages/ReviewPage';

const INITIAL_STATE: WizardState = {
  page: 'landing',
  operation: null,
  environments: null,
  sourceEnv: null,
  destinationEnv: null,
  selectedEnv: null,
  allTables: [],
  selectedTables: [],
  keyColumns: {},
  availableKeyColumns: {},
  systemSettings: {},
};

export function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | 'checking'>('checking');
  const [state, setState] = useState<WizardState>(INITIAL_STATE);

  // ── Auth gate ─────────────────────────────────────────────
  useEffect(() => {
    checkAuth().then(({ status }) => {
      if (status === 'unauthenticated') {
        // On SWA but not logged in → redirect to AAD login immediately.
        // Store current path so SWA returns here after login.
        window.location.href = `/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent(window.location.pathname)}`;
      } else {
        setAuthStatus(status);
      }
    });
  }, []);

  const update = useCallback((partial: Partial<WizardState>) => {
    setState((prev) => ({ ...prev, ...partial }));
  }, []);

  const navigate = useCallback((page: Page) => {
    setState((prev) => ({ ...prev, page }));
  }, []);

  const handleStartOver = useCallback(() => {
    resetConversation();
    // Preserve fetched environments and tables so the agent is not called again
    // within the same browser session. Only user selections and navigation reset.
    setState((prev) => ({
      ...INITIAL_STATE,
      environments: prev.environments,
      allTables: prev.allTables,
    }));
  }, []);

  const isSettingsOp = state.operation === 'update-settings';
  const isSyncOp = state.operation === 'initial-sync' || state.operation === 'delta-sync';

  // ── Derived helpers ───────────────────────────────────────

  const handleLandingNext = () => navigate('environments');

  const handleEnvsNext = () =>
    navigate(isSettingsOp ? 'system-settings' : 'tables');

  const handleTablesNext = () => {
    // Skip key-columns page when all selected tables are Many-to-Many —
    // M2M entities don't have key columns to configure.
    const allM2M = state.selectedTables.length > 0 &&
      state.selectedTables.every((t) => t.abs_migrationtype === 745940001);
    navigate(isSyncOp && !allM2M ? 'key-columns' : 'review');
  };

  const handleKeyColumnsNext = () => navigate('review');

  // ── Prop callbacks (stable via closure over "update") ─────

  const onOperationSelect = useCallback(
    (op: Operation) => update({ operation: op }),
    [update],
  );

  const onEnvironmentsLoaded = useCallback(
    (envs: Environment[]) => update({ environments: envs }),
    [update],
  );

  const onSourceChange = useCallback(
    (env: Environment | null) => update({ sourceEnv: env }),
    [update],
  );

  const onDestinationChange = useCallback(
    (env: Environment | null) => update({ destinationEnv: env }),
    [update],
  );

  const onSelectedEnvChange = useCallback(
    (env: Environment | null) => update({ selectedEnv: env }),
    [update],
  );

  const onTablesLoaded = useCallback(
    (tables: TableEntity[]) => update({ allTables: tables }),
    [update],
  );

  const onSelectionChange = useCallback(
    (tables: TableEntity[]) => update({ selectedTables: tables }),
    [update],
  );

  const onKeyColumnsChange = useCallback(
    (kc: Record<string, string[]>) => update({ keyColumns: kc }),
    [update],
  );

  const onAvailableKeyColumnsChange = useCallback(
    (cols: Record<string, KeyColumnInfo[]>) => update({ availableKeyColumns: cols }),
    [update],
  );

  const onSettingsChange = useCallback(
    (s: SystemSettings) => update({ systemSettings: s }),
    [update],
  );

  // ── Render ────────────────────────────────────────────────

  // ── Auth gate render ─────────────────────────────────────
  if (authStatus === 'checking' || authStatus === 'unauthenticated') {
    return (
      <div className="auth-gate">
        <div className="auth-gate-card">
          <div className="auth-gate-spinner" />
          <p className="auth-gate-msg">Verifying your identity…</p>
        </div>
      </div>
    );
  }

  if (authStatus === 'wrong-tenant') {
    return (
      <div className="auth-gate">
        <div className="auth-gate-card">
          <p className="auth-gate-msg" style={{ color: '#dc2626', fontWeight: 600 }}>Access Denied</p>
          <p className="auth-gate-msg">Your account does not belong to the authorised organisation.</p>
          <a href="/.auth/logout" style={{ fontSize: '.85rem', color: '#2563eb' }}>Sign out and try a different account</a>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      <Header />
      <main className="main-content">
        <div className="wizard-wrap">
          {/* Show stepper on all pages except landing */}
          {state.page !== 'landing' && (
            <Stepper currentPage={state.page} operation={state.operation} />
          )}

          {/* Landing */}
          {state.page === 'landing' && (
            <LandingPage
              selectedOperation={state.operation}
              onSelect={onOperationSelect}
              onNext={handleLandingNext}
            />
          )}

          {/* Environments */}
          {state.page === 'environments' && state.operation && (
            <EnvironmentPage
              operation={state.operation}
              environments={state.environments}
              sourceEnv={state.sourceEnv}
              destinationEnv={state.destinationEnv}
              selectedEnv={state.selectedEnv}
              onEnvironmentsLoaded={onEnvironmentsLoaded}
              onSourceChange={onSourceChange}
              onDestinationChange={onDestinationChange}
              onSelectedEnvChange={onSelectedEnvChange}
              onBack={() => navigate('landing')}
              onNext={handleEnvsNext}
            />
          )}

          {/* Tables (sync / diff operations only) */}
          {state.page === 'tables' &&
            state.sourceEnv &&
            state.destinationEnv && (
              <TablesPage
                sourceEnv={state.sourceEnv}
                destinationEnv={state.destinationEnv}
                allTables={state.allTables}
                selectedTables={state.selectedTables}
                onTablesLoaded={onTablesLoaded}
                onSelectionChange={onSelectionChange}
                onBack={() => navigate('environments')}
                onNext={handleTablesNext}
              />
            )}

          {/* Key Columns (initial-sync / delta-sync only) */}
          {state.page === 'key-columns' &&
            state.sourceEnv &&
            state.selectedTables.length > 0 && (
              <KeyColumnsPage
                sourceEnv={state.sourceEnv}
                selectedTables={state.selectedTables}
                keyColumns={state.keyColumns}
                availableKeyColumns={state.availableKeyColumns}
                onKeyColumnsChange={onKeyColumnsChange}
                onAvailableKeyColumnsChange={onAvailableKeyColumnsChange}
                onBack={() => navigate('tables')}
                onNext={handleKeyColumnsNext}
              />
            )}

          {/* System Settings (update-settings operation only) */}
          {state.page === 'system-settings' && state.selectedEnv && (
            <SystemSettingsPage
              environment={state.selectedEnv}
              settings={state.systemSettings}
              onSettingsChange={onSettingsChange}
              onBack={() => navigate('environments')}
              onDone={handleStartOver}
            />
          )}

          {/* Review (sync / diff operations only) */}
          {state.page === 'review' &&
            state.operation &&
            state.sourceEnv &&
            state.destinationEnv && (
              <ReviewPage
                operation={state.operation}
                sourceEnv={state.sourceEnv}
                destinationEnv={state.destinationEnv}
                selectedTables={state.selectedTables}
                keyColumns={state.keyColumns}
                onBack={() => navigate(isSyncOp ? 'key-columns' : 'tables')}
                onStartOver={handleStartOver}
              />
            )}
        </div>
      </main>
    </div>
  );
}
