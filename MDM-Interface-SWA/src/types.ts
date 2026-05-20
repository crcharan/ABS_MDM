// ============================================================
// Master Data Manager – Shared Types
// ============================================================

export type Operation =
  | 'initial-sync'
  | 'delta-sync'
  | 'find-difference'
  | 'update-settings';

export type Page =
  | 'landing'
  | 'environments'
  | 'tables'
  | 'key-columns'
  | 'system-settings'
  | 'review';

export interface KeyColumnInfo {
  logicalName: string;
  displayName: string;
  type: 'String' | 'Uniqueidentifier';
}

export interface Environment {
  envName: string;
  envDisplayName: string;
  envURL: string;
}

export interface TableEntity {
  abs_entitylogicalname: string;
  abs_entityname: string;
  abs_importorder: number;
  abs_migrationtype: number; // 745940000 = Entity, 745940001 = Many-to-Many
}

export interface SystemSettings {
  maxFileSize?: number;
  enableUCI?: boolean;
}

export interface SyncResultItem {
  id: string;
  status: 'synced' | 'failed';
  error?: string;
}

export interface SyncResult {
  content: Array<{ text: string; type: string }>;
  errors: string[];
  results: SyncResultItem[];
  summary: {
    entity: string;
    failed: number;
    synced: number;
    totalFetched: number;
  };
}

export interface WizardState {
  page: Page;
  operation: Operation | null;
  /** null = not yet fetched; Environment[] = loaded */
  environments: Environment[] | null;
  sourceEnv: Environment | null;
  destinationEnv: Environment | null;
  /** Used for "Update system settings" operation only */
  selectedEnv: Environment | null;
  allTables: TableEntity[];
  selectedTables: TableEntity[];
  /** entityLogicalName → selected key column logical names */
  keyColumns: Record<string, string[]>;
  /** entityLogicalName → available key column definitions (cached after first fetch) */
  availableKeyColumns: Record<string, KeyColumnInfo[]>;
  systemSettings: SystemSettings;
}
