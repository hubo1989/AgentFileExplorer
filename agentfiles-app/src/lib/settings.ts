import { Store } from "@tauri-apps/plugin-store";
import { DEFAULT_SETTINGS, type ChopsSettings } from "./types";

const SETTINGS_STORE_PATH = "settings.json";
const SETTINGS_KEY = "settings";
const MIGRATION_KEY = "migration";

export interface MigrationState {
  obsidianImportCompleted: boolean;
  importedAt: string | null;
  sourceVaultPath: string | null;
  dismissedAt: string | null;
}

export const DEFAULT_MIGRATION_STATE: MigrationState = {
  obsidianImportCompleted: false,
  importedAt: null,
  sourceVaultPath: null,
  dismissedAt: null,
};

export interface StoreLike {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  save(): Promise<void>;
}

export interface SettingsDependencies {
  store?: StoreLike;
}

let settingsStorePromise: Promise<StoreLike> | null = null;

function mergeSettings(
  stored: Partial<ChopsSettings> | null | undefined,
): ChopsSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    tools: {
      ...DEFAULT_SETTINGS.tools,
      ...(stored?.tools ?? {}),
    },
    favorites: stored?.favorites ?? DEFAULT_SETTINGS.favorites,
    collections: stored?.collections ?? DEFAULT_SETTINGS.collections,
    customScanPaths: stored?.customScanPaths ?? DEFAULT_SETTINGS.customScanPaths,
  };
}

function mergeMigrationState(
  stored: Partial<MigrationState> | null | undefined,
): MigrationState {
  return {
    ...DEFAULT_MIGRATION_STATE,
    ...stored,
  };
}

async function getSettingsStore(
  dependencies: SettingsDependencies = {},
): Promise<StoreLike> {
  if (dependencies.store) {
    return dependencies.store;
  }

  if (!settingsStorePromise) {
    settingsStorePromise = Store.load(SETTINGS_STORE_PATH, {
      defaults: {
        [SETTINGS_KEY]: DEFAULT_SETTINGS,
      },
      autoSave: 200,
    });
  }

  return settingsStorePromise;
}

export async function loadSettings(
  dependencies: SettingsDependencies = {},
): Promise<ChopsSettings> {
  const store = await getSettingsStore(dependencies);
  const stored = await store.get<Partial<ChopsSettings>>(SETTINGS_KEY);
  return mergeSettings(stored);
}

export async function saveSettings(
  settings: ChopsSettings,
  dependencies: SettingsDependencies = {},
): Promise<ChopsSettings> {
  const nextSettings = mergeSettings(settings);
  const store = await getSettingsStore(dependencies);
  await store.set(SETTINGS_KEY, nextSettings);
  await store.save();
  return nextSettings;
}

export async function loadMigrationState(
  dependencies: SettingsDependencies = {},
): Promise<MigrationState> {
  const store = await getSettingsStore(dependencies);
  const stored = await store.get<Partial<MigrationState>>(MIGRATION_KEY);
  return mergeMigrationState(stored);
}

export async function saveMigrationState(
  state: MigrationState,
  dependencies: SettingsDependencies = {},
): Promise<MigrationState> {
  const nextState = mergeMigrationState(state);
  const store = await getSettingsStore(dependencies);
  await store.set(MIGRATION_KEY, nextState);
  await store.save();
  return nextState;
}

export function resetSettingsStoreCache(): void {
  settingsStorePromise = null;
}
