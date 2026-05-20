import { useEffect, useState } from 'react';
import { getAuthUser } from '../authService';
import type { AuthUser } from '../authService';

const DatabaseIcon = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <ellipse cx="12" cy="5" rx="9" ry="3" />
    <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
    <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
  </svg>
);

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

export function Header() {
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    getAuthUser().then(setUser).catch(() => setUser(null));
  }, []);

  return (
    <header className="app-header">
      <div className="header-brand">
        <div className="header-logo">
          <DatabaseIcon />
        </div>
        <div className="header-text">
          <span className="header-title">Master Data Manager</span>
          <span className="header-sub">Data Synchronisation Platform</span>
        </div>
      </div>

      <div className="header-right">
        {user && (
          <div className="header-user">
            <div className="header-user-avatar" title={user.email}>
              {getInitials(user.name)}
            </div>
            <div className="header-user-info">
              <span className="header-user-name">{user.name}</span>
              <span className="header-user-email">{user.email}</span>
            </div>
            <a className="header-signout" href="/.auth/logout" title="Sign out">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </a>
          </div>
        )}
        <span className="header-chip">Powered by Copilot</span>
      </div>
    </header>
  );
}
