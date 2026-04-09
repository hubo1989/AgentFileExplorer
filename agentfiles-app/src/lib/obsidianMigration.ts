import { desktopDir, documentDir, homeDir, join } from "@tauri-apps/api/path";
import { exists, readDir, readTextFile } from "@tauri-apps/plugin-fs";
import {
  saveMigrationState,
  saveSettings,
  type MigrationState,
  type SettingsDependencies,
} from "./settings";
import { type ChopsSettings } from "./types";

const OBSIDIAN_DATA_PATH_SEGMENTS = [".obsidian", "plugins", "agentfiles", "data.json"] as const;

export interface ObsidianMigrationCandidate {
  vaultPath: string;
  dataPath: string;
}

interface ImportObsidianSettingsParams {
  vaultPath: string;
  currentSettings: ChopsSettings;
  now?: () => string;
}

interface ObsidianMigrationDependencies extends SettingsDependencies {
  existsPath?: (path: string) => Promise<boolean>;
  joinPath?: (...parts: string[]) => Promise<string>;
  listDirectories?: (path: string) => Promise<string[]>;
  readText?: (path: string) => Promise<string>;
  getDesktopDir?: () => Promise<string>;
  getDocumentDir?: () => Promise<string>;
  getHomeDir?: () => Promise<string>;
}

interface FindCandidatesOptions {
  roots?: string[];
  maxDepth?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  return value.filter((entry): entry is string => typeof entry === "string");
}

function toBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function toNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function toPackageRunner(
  value: unknown,
): ChopsSettings["packageRunner"] | undefined {
  return value === "auto" || value === "npx" || value === "bunx" ? value : undefined;
}

function normalizeToolSettings(
  value: unknown,
): ChopsSettings["tools"] | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const tools = Object.entries(value).reduce<ChopsSettings["tools"]>((accumulator, [toolId, config]) => {
    if (!isRecord(config)) {
      return accumulator;
    }

    accumulator[toolId] = {
      enabled: config.enabled === false ? false : true,
      customPaths: toStringArray(config.customPaths) ?? [],
    };
    return accumulator;
  }, {});

  return Object.keys(tools).length > 0 ? tools : {};
}

function normalizeCollections(
  value: unknown,
): ChopsSettings["collections"] | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const collections = Object.entries(value).reduce<ChopsSettings["collections"]>(
    (accumulator, [name, itemIds]) => {
      const normalizedIds = toStringArray(itemIds);
      if (normalizedIds && normalizedIds.length > 0) {
        accumulator[name] = normalizedIds;
      }
      return accumulator;
    },
    {},
  );

  return collections;
}

export function extractImportableSettings(
  value: unknown,
): Partial<ChopsSettings> {
  if (!isRecord(value)) {
    return {};
  }

  return {
    favorites: toStringArray(value.favorites),
    collections: normalizeCollections(value.collections),
    tools: normalizeToolSettings(value.tools),
    watchEnabled: toBoolean(value.watchEnabled),
    watchDebounceMs: toNumber(value.watchDebounceMs),
    customScanPaths: toStringArray(value.customScanPaths),
    projectScanEnabled: toBoolean(value.projectScanEnabled),
    projectsHomeDir:
      typeof value.projectsHomeDir === "string" ? value.projectsHomeDir : undefined,
    packageRunner: toPackageRunner(value.packageRunner),
  };
}

function mergeImportedSettings(
  currentSettings: ChopsSettings,
  importedSettings: Partial<ChopsSettings>,
): ChopsSettings {
  return {
    ...currentSettings,
    ...importedSettings,
    tools: {
      ...currentSettings.tools,
      ...(importedSettings.tools ?? {}),
    },
    favorites: importedSettings.favorites ?? currentSettings.favorites,
    collections: importedSettings.collections ?? currentSettings.collections,
    customScanPaths:
      importedSettings.customScanPaths ?? currentSettings.customScanPaths,
  };
}

async function defaultListDirectories(path: string): Promise<string[]> {
  try {
    const entries = await readDir(path);
    return entries
      .filter((entry) => entry.isDirectory)
      .map((entry) => `${path}/${entry.name}`);
  } catch {
    return [];
  }
}

async function buildCandidateDataPath(
  vaultPath: string,
  joinPath: (...parts: string[]) => Promise<string>,
): Promise<string> {
  return joinPath(vaultPath, ...OBSIDIAN_DATA_PATH_SEGMENTS);
}

async function collectVaultRoots(
  root: string,
  maxDepth: number,
  listDirectories: (path: string) => Promise<string[]>,
): Promise<string[]> {
  const visited = new Set<string>();
  const queue: Array<{ path: string; depth: number }> = [{ path: root, depth: 0 }];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || visited.has(current.path)) {
      continue;
    }

    visited.add(current.path);
    if (current.depth >= maxDepth) {
      continue;
    }

    const directories = await listDirectories(current.path);
    for (const directory of directories) {
      if (!visited.has(directory)) {
        queue.push({ path: directory, depth: current.depth + 1 });
      }
    }
  }

  return Array.from(visited);
}

async function getDefaultRoots(
  dependencies: ObsidianMigrationDependencies,
): Promise<string[]> {
  const resolveDocumentDir = dependencies.getDocumentDir ?? documentDir;
  const resolveDesktopDir = dependencies.getDesktopDir ?? desktopDir;
  const resolveHomeDir = dependencies.getHomeDir ?? homeDir;
  const joinPath = dependencies.joinPath ?? join;
  const settled = await Promise.allSettled([
    resolveDocumentDir(),
    resolveDesktopDir(),
    resolveHomeDir().then((path) => joinPath(path, "Projects")),
  ]);

  return settled.flatMap((result) =>
    result.status === "fulfilled" && result.value ? [result.value] : [],
  );
}

export async function findObsidianMigrationCandidates(
  options: FindCandidatesOptions = {},
  dependencies: ObsidianMigrationDependencies = {},
): Promise<ObsidianMigrationCandidate[]> {
  const joinPath = dependencies.joinPath ?? join;
  const existsPath = dependencies.existsPath ?? exists;
  const listDirectories = dependencies.listDirectories ?? defaultListDirectories;
  const roots = options.roots ?? (await getDefaultRoots(dependencies));
  const maxDepth = Math.max(0, options.maxDepth ?? 2);
  const visitedVaults = new Set<string>();
  const candidates: ObsidianMigrationCandidate[] = [];

  for (const root of roots) {
    const vaultRoots = await collectVaultRoots(root, maxDepth, listDirectories);
    for (const vaultPath of vaultRoots) {
      if (visitedVaults.has(vaultPath)) {
        continue;
      }

      const dataPath = await buildCandidateDataPath(vaultPath, joinPath);
      if (!(await existsPath(dataPath))) {
        continue;
      }

      visitedVaults.add(vaultPath);
      candidates.push({
        vaultPath,
        dataPath,
      });
    }
  }

  return candidates;
}

export async function importObsidianSettings(
  params: ImportObsidianSettingsParams,
  dependencies: ObsidianMigrationDependencies = {},
): Promise<{
  settings: ChopsSettings;
  migration: MigrationState;
}> {
  const joinPath = dependencies.joinPath ?? join;
  const readText = dependencies.readText ?? readTextFile;
  const dataPath = await buildCandidateDataPath(params.vaultPath, joinPath);
  const content = await readText(dataPath);
  const importedSettings = extractImportableSettings(JSON.parse(content));
  const nextSettings = await saveSettings(
    mergeImportedSettings(params.currentSettings, importedSettings),
    dependencies,
  );
  const nextMigrationState = await saveMigrationState(
    {
      obsidianImportCompleted: true,
      importedAt: (params.now ?? (() => new Date().toISOString()))(),
      sourceVaultPath: params.vaultPath,
      dismissedAt: null,
    },
    dependencies,
  );

  return {
    settings: nextSettings,
    migration: nextMigrationState,
  };
}
