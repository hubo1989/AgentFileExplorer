import { check, type Update } from "@tauri-apps/plugin-updater";

export interface UpdaterRuntimeConfig {
  enabled: boolean;
}

export interface AvailableAppUpdate {
  version: string;
  currentVersion: string;
  notes?: string;
  publishedAt?: string;
  downloadAndInstall: (
    onEvent?: (event: unknown) => void,
    options?: unknown,
  ) => Promise<void>;
}

export type AppUpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "unconfigured" }
  | { kind: "up-to-date" }
  | { kind: "installing"; version: string }
  | { kind: "installed"; version: string }
  | {
      kind: "available";
      version: string;
      currentVersion: string;
      notes?: string;
      publishedAt?: string;
      update: AvailableAppUpdate;
    }
  | { kind: "error"; message: string };

interface UpdaterDependencies {
  check?: () => Promise<Update | null>;
}

export function createUpdaterRuntimeConfig(
  env: Record<string, string | undefined> = import.meta.env,
): UpdaterRuntimeConfig {
  return {
    enabled: env.VITE_AGENTFILES_ENABLE_UPDATER === "true",
  };
}

function mapAvailableUpdate(update: Update): AvailableAppUpdate {
  return {
    version: update.version,
    currentVersion: update.currentVersion,
    notes: update.body,
    publishedAt: update.date,
    downloadAndInstall: update.downloadAndInstall.bind(update),
  };
}

export async function checkForAppUpdate(
  config: UpdaterRuntimeConfig,
  dependencies: UpdaterDependencies = {},
): Promise<AppUpdateState> {
  if (!config.enabled) {
    return { kind: "unconfigured" };
  }

  const runCheck = dependencies.check ?? check;

  try {
    const update = await runCheck();
    if (!update) {
      return { kind: "up-to-date" };
    }

    const mapped = mapAvailableUpdate(update);
    return {
      kind: "available",
      version: mapped.version,
      currentVersion: mapped.currentVersion,
      notes: mapped.notes,
      publishedAt: mapped.publishedAt,
      update: mapped,
    };
  } catch (error) {
    return {
      kind: "error",
      message: String(error),
    };
  }
}

export async function installAppUpdate(
  config: UpdaterRuntimeConfig,
  update: AvailableAppUpdate,
): Promise<AppUpdateState> {
  if (!config.enabled) {
    return { kind: "unconfigured" };
  }

  try {
    await update.downloadAndInstall();
    return {
      kind: "installed",
      version: update.version,
    };
  } catch (error) {
    return {
      kind: "error",
      message: String(error),
    };
  }
}
