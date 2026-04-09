import { fetch } from "@tauri-apps/plugin-http";
import { join } from "@tauri-apps/api/path";
import { executeShellCommand, findBinary, getUserHomeDir, readJsonFile, removePath, writeJsonFile } from "./runtime";

export interface MarketplaceSkill {
  id: string;
  skillId: string;
  name: string;
  source: string;
  installs: number;
  description?: string;
  content?: string;
  installed?: boolean;
}

interface RepoTree {
  branch: string;
  files: string[];
}

interface MarketplaceDependencies {
  fetchJson?: <T>(url: string) => Promise<T>;
  fetchText?: (url: string) => Promise<string>;
  getInstalledNames?: () => Promise<Set<string>>;
  detectBunx?: () => Promise<boolean>;
  executeRunner?: (
    runnerAlias: "skills-npx" | "skills-bunx",
    args: string[],
  ) => Promise<{ success: boolean; output: string }>;
  cleanupCopies?: (skillName: string) => Promise<void>;
  getRepoTree?: (source: string) => Promise<RepoTree>;
}

const API_BASE = "https://skills.sh/api";
const treeCache = new Map<string, RepoTree>();

export const VALID_AGENTS: { id: string; label: string }[] = [
  { id: "claude-code", label: "Claude Code" },
  { id: "cursor", label: "Cursor" },
  { id: "codex", label: "Codex" },
  { id: "github-copilot", label: "GitHub Copilot" },
  { id: "windsurf", label: "Windsurf" },
  { id: "amp", label: "Amp" },
  { id: "opencode", label: "OpenCode" },
  { id: "cline", label: "Cline" },
  { id: "gemini-cli", label: "Gemini CLI" },
  { id: "goose", label: "Goose" },
  { id: "kiro-cli", label: "Kiro" },
  { id: "roo", label: "Roo Code" },
  { id: "continue", label: "Continue" },
  { id: "antigravity", label: "Antigravity" },
  { id: "warp", label: "Warp" },
  { id: "pi", label: "Pi" },
  { id: "replit", label: "Replit" },
];

export const TOOL_TO_AGENT: Record<string, string> = {
  "claude-code": "claude-code",
  cursor: "cursor",
  codex: "codex",
  copilot: "github-copilot",
  windsurf: "windsurf",
  amp: "amp",
  opencode: "opencode",
  antigravity: "antigravity",
  "claude-desktop": "claude-code",
  pi: "pi",
  "global-agents": "claude-code",
  aider: "claude-code",
};

async function defaultFetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
    },
  });
  return (await response.json()) as T;
}

async function defaultFetchText(url: string): Promise<string> {
  const response = await fetch(url);
  return response.text();
}

function buildCandidateNames(
  skillName: string,
  skillId: string,
  source: string,
): Set<string> {
  const idParts = skillId.split("/");
  const folderName = idParts.at(-1) || skillName;
  const candidates = new Set([folderName, skillName]);

  for (const part of source.split("/")) {
    if (skillName.startsWith(`${part}-`)) {
      candidates.add(skillName.slice(part.length + 1));
    }
    for (const sub of part.split("-")) {
      if (skillName.startsWith(`${sub}-`)) {
        candidates.add(skillName.slice(sub.length + 1));
      }
    }
  }

  return candidates;
}

function selectSkillContentPath(
  files: string[],
  skillName: string,
  skillId: string,
  source: string,
): string {
  const candidates = buildCandidateNames(skillName, skillId, source);

  const directMatch = files.find((file) => {
    const dir = file.replace("/SKILL.md", "").split("/").pop() || "";
    return candidates.has(dir);
  });
  if (directMatch) {
    return directMatch;
  }

  const fuzzyMatch = files.find((file) => {
    const dir = file.replace("/SKILL.md", "").split("/").pop() || "";
    return skillName.includes(dir) || dir.includes(skillName);
  });

  return fuzzyMatch || `skills/${skillName}/SKILL.md`;
}

async function getLockPath(): Promise<string> {
  return join(await getUserHomeDir(), ".agents", ".skill-lock.json");
}

async function defaultGetInstalledNames(): Promise<Set<string>> {
  const lockPath = await getLockPath();
  const data = await readJsonFile<{ skills?: Record<string, unknown> }>(lockPath);
  return new Set(Object.keys(data?.skills ?? {}));
}

async function defaultDetectBunx(): Promise<boolean> {
  return (await findBinary("bunx")) !== null;
}

async function executeSkillsRunner(
  runnerAlias: "skills-npx" | "skills-bunx",
  args: string[],
): Promise<{ success: boolean; output: string }> {
  const result = await executeShellCommand(runnerAlias, args);
  const output = result.stdout.trim() || result.stderr.trim();
  return {
    success:
      result.code === 0 ||
      output.includes("Done") ||
      output.includes("Installed") ||
      output.includes("Removed") ||
      output.includes("Updated") ||
      output.includes("already up to date"),
    output,
  };
}

async function resolveRunnerAlias(
  preference: "auto" | "npx" | "bunx",
  detectBunx: () => Promise<boolean>,
): Promise<"skills-npx" | "skills-bunx"> {
  if (preference === "npx") {
    return "skills-npx";
  }
  if (preference === "bunx") {
    return "skills-bunx";
  }
  return (await detectBunx()) ? "skills-bunx" : "skills-npx";
}

async function defaultCleanupCopies(skillName: string): Promise<void> {
  const home = await getUserHomeDir();
  const directories = [
    join(home, ".claude", "skills", skillName),
    join(home, ".cursor", "skills", skillName),
    join(home, ".codex", "skills", skillName),
    join(home, ".codeium", "windsurf", "skills", skillName),
    join(home, ".config", "amp", "skills", skillName),
    join(home, ".config", "opencode", "skills", skillName),
    join(home, ".copilot", "skills", skillName),
    join(home, ".agents", "skills", skillName),
  ];

  for (const skillPathPromise of directories) {
    await removePath(await skillPathPromise);
  }

  const lockPath = await getLockPath();
  const data = await readJsonFile<{ skills?: Record<string, unknown> }>(lockPath);
  if (data?.skills?.[skillName]) {
    delete data.skills[skillName];
    await writeJsonFile(lockPath, data);
  }
}

async function defaultGetRepoTree(source: string): Promise<RepoTree> {
  const cached = treeCache.get(source);
  if (cached) {
    return cached;
  }

  const repo = await defaultFetchJson<{ default_branch?: string }>(
    `https://api.github.com/repos/${source}`,
  );
  const branch = repo.default_branch || "main";
  const tree = await defaultFetchJson<{
    tree?: Array<{ path: string }>;
  }>(
    `https://api.github.com/repos/${source}/git/trees/${branch}?recursive=1`,
  );

  const result = {
    branch,
    files: (tree.tree ?? [])
      .filter((entry) => entry.path.endsWith("/SKILL.md"))
      .map((entry) => entry.path),
  };
  treeCache.set(source, result);
  return result;
}

export async function searchSkills(
  query: string,
  dependencies: MarketplaceDependencies = {},
): Promise<MarketplaceSkill[]> {
  if (query.length < 2) {
    return [];
  }

  try {
    const fetchJson = dependencies.fetchJson ?? defaultFetchJson;
    const getInstalledNames =
      dependencies.getInstalledNames ?? defaultGetInstalledNames;
    const [data, installed] = await Promise.all([
      fetchJson<{
        skills?: MarketplaceSkill[];
      }>(`${API_BASE}/search?q=${encodeURIComponent(query)}&limit=30`),
      getInstalledNames(),
    ]);

    return (data.skills ?? []).map((skill) => ({
      ...skill,
      installed: installed.has(skill.name),
    }));
  } catch {
    return [];
  }
}

export async function fetchSkillContent(
  source: string,
  skillName: string,
  skillId: string,
  dependencies: MarketplaceDependencies = {},
): Promise<string | null> {
  try {
    const getRepoTree = dependencies.getRepoTree ?? defaultGetRepoTree;
    const fetchText = dependencies.fetchText ?? defaultFetchText;
    const { branch, files } = await getRepoTree(source);
    const path = selectSkillContentPath(files, skillName, skillId, source);
    return fetchText(
      `https://raw.githubusercontent.com/${source}/${branch}/${path}`,
    );
  } catch {
    return null;
  }
}

export async function getPopularSkills(
  dependencies: MarketplaceDependencies = {},
): Promise<MarketplaceSkill[]> {
  const seen = new Set<string>();
  const results: MarketplaceSkill[] = [];

  for (const query of ["react", "next", "clerk", "stripe", "ai"]) {
    const skills = await searchSkills(query, dependencies);
    for (const skill of skills) {
      if (seen.has(skill.id)) {
        continue;
      }
      seen.add(skill.id);
      results.push(skill);
    }
  }

  return results.sort((left, right) => right.installs - left.installs).slice(0, 20);
}

export async function installSkill(
  source: string,
  agents: string[],
  options: { runner?: "auto" | "npx" | "bunx"; global?: boolean } = {},
  dependencies: MarketplaceDependencies = {},
): Promise<{ success: boolean; output: string }> {
  const detectBunx = dependencies.detectBunx ?? defaultDetectBunx;
  const executeRunner = dependencies.executeRunner ?? executeSkillsRunner;
  const runnerAlias = await resolveRunnerAlias(options.runner ?? "auto", detectBunx);
  const args = ["skills", "add", source, "-a", ...(agents.length > 0 ? agents : ["*"])];
  if (options.global) {
    args.push("-g");
  }
  args.push("-y");
  return executeRunner(runnerAlias, args);
}

export async function removeSkill(
  skillName: string,
  runner: "auto" | "npx" | "bunx" = "auto",
  dependencies: MarketplaceDependencies = {},
): Promise<{ success: boolean; output: string }> {
  const detectBunx = dependencies.detectBunx ?? defaultDetectBunx;
  const executeRunner = dependencies.executeRunner ?? executeSkillsRunner;
  const cleanupCopies = dependencies.cleanupCopies ?? defaultCleanupCopies;
  const runnerAlias = await resolveRunnerAlias(runner, detectBunx);
  const result = await executeRunner(runnerAlias, [
    "skills",
    "remove",
    skillName,
    "-y",
  ]);
  await cleanupCopies(skillName);
  return {
    success: true,
    output: result.output || `Cleaned ${skillName}`,
  };
}

export async function updateAllSkills(
  runner: "auto" | "npx" | "bunx" = "auto",
  dependencies: MarketplaceDependencies = {},
): Promise<{ success: boolean; output: string; count: number }> {
  const detectBunx = dependencies.detectBunx ?? defaultDetectBunx;
  const executeRunner = dependencies.executeRunner ?? executeSkillsRunner;
  const runnerAlias = await resolveRunnerAlias(runner, detectBunx);
  const result = await executeRunner(runnerAlias, ["skills", "update"]);
  const match = result.output.match(/Updated (\d+) skill/);
  return {
    ...result,
    count: match ? Number.parseInt(match[1], 10) : 0,
  };
}

export async function refreshInstalledStatus(
  skills: MarketplaceSkill[],
  dependencies: MarketplaceDependencies = {},
): Promise<MarketplaceSkill[]> {
  const getInstalledNames =
    dependencies.getInstalledNames ?? defaultGetInstalledNames;
  const installed = await getInstalledNames();
  return skills.map((skill) => ({
    ...skill,
    installed: installed.has(skill.name),
  }));
}

export function formatInstalls(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1)}M`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1)}K`;
  }
  return String(count);
}
