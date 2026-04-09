import { homeDir, join } from "@tauri-apps/api/path";
import { exists, readDir, readTextFile, remove, writeTextFile } from "@tauri-apps/plugin-fs";
import { Command } from "@tauri-apps/plugin-shell";

export interface ShellCommandResult {
  code: number | null;
  signal: number | null;
  stdout: string;
  stderr: string;
}

const SYSTEM_BIN_DIRS = ["/usr/local/bin", "/opt/homebrew/bin"];
let homeDirPromise: Promise<string> | null = null;
let searchPathPromise: Promise<string[]> | null = null;

function stripTrailingSlash(path: string): string {
  return path.replace(/[\\/]+$/, "");
}

export async function getUserHomeDir(): Promise<string> {
  if (!homeDirPromise) {
    homeDirPromise = homeDir().then(stripTrailingSlash);
  }

  return homeDirPromise;
}

export async function pathExists(path: string): Promise<boolean> {
  try {
    return await exists(path);
  } catch {
    return false;
  }
}

export async function readJsonFile<T>(path: string): Promise<T | null> {
  if (!(await pathExists(path))) {
    return null;
  }

  try {
    return JSON.parse(await readTextFile(path)) as T;
  } catch {
    return null;
  }
}

export async function writeJsonFile(path: string, value: unknown): Promise<void> {
  await writeTextFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

export async function removePath(path: string): Promise<void> {
  try {
    await remove(path, { recursive: true });
  } catch {
    // ignore cleanup failures for now; callers already treat cleanup as best effort
  }
}

export async function deletePath(path: string): Promise<void> {
  await remove(path, { recursive: true });
}

async function listDirectoryPaths(path: string): Promise<string[]> {
  try {
    const entries = await readDir(path);
    return entries
      .filter((entry) => entry.isDirectory || entry.isSymlink)
      .map((entry) => `${path}/${entry.name}`);
  } catch {
    return [];
  }
}

async function buildSearchPathEntries(): Promise<string[]> {
  const home = await getUserHomeDir();
  const homeEntries = [
    await join(home, ".local", "bin"),
    await join(home, ".bun", "bin"),
    await join(home, ".local", "share", "mise", "shims"),
  ];

  const nvmVersionDirs = await listDirectoryPaths(
    await join(home, ".nvm", "versions", "node"),
  );
  const nvmBins = await Promise.all(
    nvmVersionDirs.map((dir) => join(dir, "bin")),
  );

  const miseRoot = await join(home, ".local", "share", "mise", "installs");
  const miseBins = (
    await Promise.all(
      ["node", "bun"].map(async (runtime) => {
        const runtimeDirs = await listDirectoryPaths(await join(miseRoot, runtime));
        return Promise.all(runtimeDirs.map((dir) => join(dir, "bin")));
      }),
    )
  ).flat();

  return [...new Set([...SYSTEM_BIN_DIRS, ...homeEntries, ...nvmBins, ...miseBins])];
}

export async function getSearchPathEntries(): Promise<string[]> {
  if (!searchPathPromise) {
    searchPathPromise = buildSearchPathEntries();
  }

  return searchPathPromise;
}

export async function buildShellEnv(
  extraEnv: Record<string, string> = {},
): Promise<Record<string, string>> {
  return {
    PATH: (await getSearchPathEntries()).join(":"),
    NO_COLOR: "1",
    ...extraEnv,
  };
}

export async function findBinary(name: string): Promise<string | null> {
  for (const dir of await getSearchPathEntries()) {
    const candidate = `${dir}/${name}`;
    if (await pathExists(candidate)) {
      return candidate;
    }
  }

  return null;
}

export async function executeShellCommand(
  commandName: string,
  args: string[],
  options: { env?: Record<string, string>; cwd?: string } = {},
): Promise<ShellCommandResult> {
  const command = Command.create(commandName, args, {
    cwd: options.cwd,
    env: await buildShellEnv(options.env),
  });
  return command.execute();
}

export function resetRuntimeCaches(): void {
  homeDirPromise = null;
  searchPathPromise = null;
}
