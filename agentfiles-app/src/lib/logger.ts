import { isTauri } from "@tauri-apps/api/core";
import { BaseDirectory } from "@tauri-apps/api/path";
import { mkdir, writeTextFile } from "@tauri-apps/plugin-fs";
import {
  attachConsole,
  error as logError,
  info as logInfo,
} from "@tauri-apps/plugin-log";

interface LogAppErrorOptions {
  area?: string;
}

let consoleAttachedPromise: Promise<void> | null = null;

function normalizeError(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}\n${error.stack ?? ""}`.trim();
  }

  return String(error);
}

export async function logAppError(
  error: unknown,
  options: LogAppErrorOptions = {},
): Promise<string | null> {
  console.error(error);

  if (!isTauri()) {
    return null;
  }

  try {
    await logError(normalizeError(error), {
      keyValues: {
        area: options.area ?? "frontend",
      },
    });
  } catch {
    // fall back to file logging below if the plugin is not ready yet
  }

  const timestamp = new Date().toISOString();
  const safeArea = (options.area ?? "frontend").replace(/[^a-z0-9_-]+/gi, "-");
  const fileName = `${safeArea}/${timestamp.replace(/[:.]/g, "-")}.log`;
  const content = [
    `timestamp=${timestamp}`,
    `area=${safeArea}`,
    "",
    normalizeError(error),
    "",
  ].join("\n");

  try {
    await mkdir(safeArea, {
      baseDir: BaseDirectory.AppLog,
      recursive: true,
    });
    await writeTextFile(fileName, content, {
      baseDir: BaseDirectory.AppLog,
    });
    return fileName;
  } catch {
    return null;
  }
}

export async function initializeAppLogging(): Promise<void> {
  if (!isTauri()) {
    return;
  }

  if (!consoleAttachedPromise) {
    consoleAttachedPromise = attachConsole()
      .then(async () => {
        await logInfo("AgentFiles frontend logging attached.");
      })
      .catch(() => undefined);
  }

  await consoleAttachedPromise;
}
