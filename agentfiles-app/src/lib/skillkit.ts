import {
  executeShellCommand,
  findBinary,
  getUserHomeDir,
  pathExists,
  type ShellCommandResult,
} from "./runtime";

interface SkillkitStatsResponse {
  top_skills?: Array<{
    name: string;
    total: number;
    daily: Array<{ date: string; count: number }>;
  }>;
}

interface SkillkitConflictsResponse {
  pairs?: Array<{
    skill_a: string;
    skill_b: string;
    similarity: number;
  }>;
}

interface SkillkitWarningsResponse {
  warnings?: {
    oversized?: Array<{ name: string; lines: number }>;
    long_descriptions?: Array<{ name: string; chars: number }>;
  };
}

interface SkillkitTraceRow {
  trace_id: string;
  timestamp: string;
  tokens_total: number;
  cost_estimate: number;
  duration_ms: number;
  model: string;
}

export interface SkillkitStats {
  uses: number;
  lastUsed: string | null;
  daysSinceUsed: number | null;
  isStale: boolean;
  isHeavy: boolean;
}

export interface SkillkitStatsWithDaily extends SkillkitStats {
  daily: Array<{ date: string; count: number }>;
}

export interface SkillkitDependencies {
  isAvailable?: () => Promise<boolean>;
  executeCommand?: (args: string[]) => Promise<{
    success: boolean;
    output: string;
    raw?: ShellCommandResult;
  }>;
  now?: () => number;
}

const DEFAULT_SKILLKIT_DB_PATH = ".skillkit/analytics.db";

function splitCommand(command: string): string[] {
  return command
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function extractJsonPayload(output: string): string | null {
  const objectIndex = output.indexOf("{");
  const arrayIndex = output.indexOf("[");
  const startIndex =
    objectIndex === -1
      ? arrayIndex
      : arrayIndex === -1
        ? objectIndex
        : Math.min(objectIndex, arrayIndex);

  if (startIndex === -1) {
    return null;
  }

  return output.slice(startIndex);
}

async function defaultIsAvailable(): Promise<boolean> {
  const dbPath = await awaitSkillkitDbPath();
  return (await findBinary("skillkit")) !== null || (await pathExists(dbPath));
}

async function awaitSkillkitDbPath(): Promise<string> {
  return `${await getUserHomeDir()}/${DEFAULT_SKILLKIT_DB_PATH}`;
}

async function defaultExecuteCommand(
  args: string[],
): Promise<{ success: boolean; output: string; raw: ShellCommandResult }> {
  const raw = await executeShellCommand("skillkit", args);
  const output = raw.stdout.trim() || raw.stderr.trim();
  return {
    success: raw.code === 0,
    output,
    raw,
  };
}

function withJsonFlag(args: string[]): string[] {
  return args.includes("--json") ? args : [...args, "--json"];
}

function mapStats(
  data: SkillkitStatsResponse | null,
  now: number,
): Map<string, SkillkitStatsWithDaily> {
  const stats = new Map<string, SkillkitStatsWithDaily>();
  if (!data?.top_skills) {
    return stats;
  }

  for (const skill of data.top_skills) {
    const lastDay = skill.daily.at(-1)?.date ?? null;
    const daysSinceUsed = lastDay
      ? Math.floor((now - new Date(lastDay).getTime()) / (1000 * 60 * 60 * 24))
      : null;

    stats.set(skill.name, {
      uses: skill.total,
      lastUsed: lastDay,
      daysSinceUsed,
      isStale: daysSinceUsed !== null && daysSinceUsed > 30,
      isHeavy: false,
      daily: skill.daily,
    });
  }

  return stats;
}

export async function isSkillkitAvailable(
  dependencies: SkillkitDependencies = {},
): Promise<boolean> {
  const isAvailable = dependencies.isAvailable ?? defaultIsAvailable;
  return isAvailable();
}

export async function runSkillkitJson(
  command: string,
  dependencies: SkillkitDependencies = {},
): Promise<Record<string, unknown> | unknown[] | null> {
  if (!(await isSkillkitAvailable(dependencies))) {
    return null;
  }

  const executeCommand =
    dependencies.executeCommand ?? defaultExecuteCommand;
  const result = await executeCommand(withJsonFlag(splitCommand(command)));
  const payload = extractJsonPayload(result.output);
  if (!payload) {
    return null;
  }

  try {
    return JSON.parse(payload) as Record<string, unknown> | unknown[];
  } catch {
    return null;
  }
}

export async function getSkillkitStats(
  dependencies: SkillkitDependencies = {},
): Promise<Map<string, SkillkitStats>> {
  const stats = await getSkillkitStatsWithDaily(dependencies);
  return new Map(
    Array.from(stats.entries()).map(([name, value]) => [
      name,
      {
        uses: value.uses,
        lastUsed: value.lastUsed,
        daysSinceUsed: value.daysSinceUsed,
        isStale: value.isStale,
        isHeavy: value.isHeavy,
      },
    ]),
  );
}

export async function getSkillkitStatsWithDaily(
  dependencies: SkillkitDependencies = {},
): Promise<Map<string, SkillkitStatsWithDaily>> {
  const data = (await runSkillkitJson(
    "stats",
    dependencies,
  )) as SkillkitStatsResponse | null;

  return mapStats(data, (dependencies.now ?? Date.now)());
}

export async function getSkillConflicts(
  dependencies: SkillkitDependencies = {},
): Promise<Map<string, Array<{ skillName: string; similarity: number }>>> {
  const conflicts = new Map<string, Array<{ skillName: string; similarity: number }>>();
  const data = (await runSkillkitJson(
    "conflicts --dry-run",
    dependencies,
  )) as SkillkitConflictsResponse | null;

  for (const pair of data?.pairs ?? []) {
    if (!conflicts.has(pair.skill_a)) {
      conflicts.set(pair.skill_a, []);
    }
    if (!conflicts.has(pair.skill_b)) {
      conflicts.set(pair.skill_b, []);
    }
    conflicts.get(pair.skill_a)?.push({
      skillName: pair.skill_b,
      similarity: pair.similarity,
    });
    conflicts.get(pair.skill_b)?.push({
      skillName: pair.skill_a,
      similarity: pair.similarity,
    });
  }

  return conflicts;
}

export async function getSkillTraces(
  skillName: string,
  dependencies: SkillkitDependencies = {},
): Promise<
  Array<{
    traceId: string;
    timestamp: string;
    tokens: number;
    cost: number;
    duration: number;
    model: string;
  }>
> {
  if (!(await isSkillkitAvailable(dependencies))) {
    return [];
  }

  const executeCommand =
    dependencies.executeCommand ?? defaultExecuteCommand;
  const result = await executeCommand([
    "trace",
    "--list",
    "--skill",
    skillName,
    "--limit",
    "5",
    "--json",
  ]);

  const payload = extractJsonPayload(result.output);
  if (!payload) {
    return [];
  }

  try {
    const rows = JSON.parse(payload) as SkillkitTraceRow[];
    return rows.map((trace) => ({
      traceId: trace.trace_id,
      timestamp: trace.timestamp,
      tokens: trace.tokens_total,
      cost: trace.cost_estimate,
      duration: trace.duration_ms,
      model: trace.model || "unknown",
    }));
  } catch {
    return [];
  }
}

export async function getSkillWarnings(
  dependencies: SkillkitDependencies = {},
): Promise<{
  oversized: Array<{ name: string; lines: number }>;
  longDesc: Array<{ name: string; chars: number }>;
}> {
  const data = (await runSkillkitJson(
    "health",
    dependencies,
  )) as SkillkitWarningsResponse | null;

  return {
    oversized: data?.warnings?.oversized ?? [],
    longDesc: data?.warnings?.long_descriptions ?? [],
  };
}

export async function runSkillkitAction(
  command: string,
  dependencies: SkillkitDependencies = {},
): Promise<{ success: boolean; output: string }> {
  if (!(await isSkillkitAvailable(dependencies))) {
    return { success: false, output: "skillkit not found" };
  }

  const executeCommand =
    dependencies.executeCommand ?? defaultExecuteCommand;
  const result = await executeCommand(splitCommand(command));
  return {
    success: result.success,
    output: result.output,
  };
}

export function formatLastUsed(
  lastUsed: string | null,
  now = Date.now(),
): string {
  if (!lastUsed) {
    return "never";
  }

  const elapsedMs = now - new Date(lastUsed).getTime();
  const minutes = Math.floor(elapsedMs / 60000);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }

  const days = Math.floor(hours / 24);
  if (days < 30) {
    return `${days}d ago`;
  }

  return `${Math.floor(days / 30)}mo ago`;
}
