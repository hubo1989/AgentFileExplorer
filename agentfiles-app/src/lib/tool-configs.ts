import { join } from "@tauri-apps/api/path";
import { findBinary, getUserHomeDir, pathExists } from "./runtime";
import type { SkillPath, ToolConfig } from "./types";

interface ToolDefinition {
  id: string;
  name: string;
  color: string;
  icon: string;
  paths: Array<{ segments: string[]; type: SkillPath["type"]; pattern: SkillPath["pattern"] }>;
  agentPaths: Array<{ segments: string[]; type: SkillPath["type"]; pattern: SkillPath["pattern"] }>;
  installMarkers: string[][];
  appNames?: string[];
  cliNames?: string[];
}

interface ToolContext {
  home: string;
  xdgConfigHome: string;
}

const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    color: "#f97316",
    icon: "brain",
    paths: [
      { segments: [".claude", "skills"], type: "skill", pattern: "directory-with-skillmd" },
      { segments: [".claude", "commands"], type: "command", pattern: "flat-md" },
    ],
    agentPaths: [
      { segments: [".claude", "agents"], type: "agent", pattern: "flat-md" },
    ],
    installMarkers: [
      [".claude", "settings.json"],
      [".claude", "CLAUDE.md"],
    ],
    cliNames: ["claude"],
  },
  {
    id: "cursor",
    name: "Cursor",
    color: "#3b82f6",
    icon: "mouse-pointer",
    paths: [
      { segments: [".cursor", "skills"], type: "skill", pattern: "directory-with-skillmd" },
      { segments: [".cursor", "rules"], type: "rule", pattern: "flat-md" },
    ],
    agentPaths: [
      { segments: [".cursor", "agents"], type: "agent", pattern: "flat-md" },
    ],
    installMarkers: [[".cursor", "argv.json"]],
    appNames: ["Cursor"],
  },
  {
    id: "windsurf",
    name: "Windsurf",
    color: "#14b8a6",
    icon: "wind",
    paths: [
      { segments: [".codeium", "windsurf", "memories"], type: "memory", pattern: "flat-md" },
      { segments: [".windsurf", "rules"], type: "rule", pattern: "flat-md" },
    ],
    agentPaths: [],
    installMarkers: [[".codeium", "windsurf", "argv.json"]],
    appNames: ["Windsurf"],
  },
  {
    id: "codex",
    name: "Codex",
    color: "#22c55e",
    icon: "book",
    paths: [
      { segments: [".codex", "skills"], type: "skill", pattern: "directory-with-skillmd" },
      { segments: [".codex", "prompts"], type: "command", pattern: "flat-md" },
      { segments: [".codex", "memories"], type: "memory", pattern: "flat-md" },
    ],
    agentPaths: [
      { segments: [".codex", "agents"], type: "agent", pattern: "flat-md" },
    ],
    installMarkers: [
      [".codex", "config.toml"],
      [".codex", "auth.json"],
    ],
    cliNames: ["codex"],
  },
  {
    id: "copilot",
    name: "Copilot",
    color: "#a855f7",
    icon: "plane",
    paths: [
      { segments: [".copilot", "skills"], type: "skill", pattern: "directory-with-skillmd" },
    ],
    agentPaths: [],
    installMarkers: [[".copilot"]],
    cliNames: ["copilot"],
  },
  {
    id: "amp",
    name: "Amp",
    color: "#ec4899",
    icon: "zap",
    paths: [
      { segments: [".config", "amp", "skills"], type: "skill", pattern: "directory-with-skillmd" },
    ],
    agentPaths: [],
    installMarkers: [
      [".config", "amp", "config.json"],
      [".config", "amp", "settings.json"],
    ],
    cliNames: ["amp"],
  },
  {
    id: "opencode",
    name: "OpenCode",
    color: "#ef4444",
    icon: "terminal",
    paths: [
      { segments: [".config", "opencode", "skills"], type: "skill", pattern: "directory-with-skillmd" },
    ],
    agentPaths: [],
    installMarkers: [
      [".config", "opencode", "opencode.json"],
      [".config", "opencode", "opencode.jsonc"],
    ],
    appNames: ["OpenCode"],
    cliNames: ["opencode"],
  },
  {
    id: "pi",
    name: "Pi",
    color: "#06b6d4",
    icon: "sparkles",
    paths: [
      { segments: [".pi", "agent", "skills"], type: "skill", pattern: "directory-with-skillmd" },
    ],
    agentPaths: [],
    installMarkers: [],
    cliNames: ["pi"],
  },
  {
    id: "antigravity",
    name: "Antigravity",
    color: "#ef4444",
    icon: "arrow-up-circle",
    paths: [
      { segments: [".gemini", "antigravity", "skills"], type: "skill", pattern: "directory-with-skillmd" },
    ],
    agentPaths: [],
    installMarkers: [[".gemini", "antigravity", "skills"]],
    appNames: ["Antigravity"],
    cliNames: ["antigravity"],
  },
  {
    id: "claude-desktop",
    name: "Claude Desktop",
    color: "#f97316",
    icon: "monitor",
    paths: [],
    agentPaths: [],
    installMarkers: [],
    appNames: ["Claude"],
  },
  {
    id: "global-agents",
    name: "Global",
    color: "#a3e635",
    icon: "globe",
    paths: [
      { segments: [".agents", "skills"], type: "skill", pattern: "directory-with-skillmd" },
    ],
    agentPaths: [],
    installMarkers: [[".agents", "skills"]],
  },
  {
    id: "aider",
    name: "Aider",
    color: "#eab308",
    icon: "wrench",
    paths: [],
    agentPaths: [],
    installMarkers: [],
    cliNames: ["aider"],
  },
];

let toolConfigsPromise: Promise<ToolConfig[]> | null = null;

async function resolveHomeRelativePath(
  context: ToolContext,
  segments: string[],
): Promise<string> {
  if (segments[0] === ".config") {
    return join(context.xdgConfigHome, ...segments.slice(1));
  }
  return join(context.home, ...segments);
}

async function resolveSkillPath(
  context: ToolContext,
  input: ToolDefinition["paths"][number],
): Promise<SkillPath> {
  return {
    baseDir: await resolveHomeRelativePath(context, input.segments),
    type: input.type,
    pattern: input.pattern,
  };
}

async function appExists(context: ToolContext, name: string): Promise<boolean> {
  const systemApp = `/Applications/${name}.app`;
  const userApp = await join(context.home, "Applications", `${name}.app`);
  return (await pathExists(systemApp)) || (await pathExists(userApp));
}

async function cliExists(_context: ToolContext, name: string): Promise<boolean> {
  return (await findBinary(name)) !== null;
}

async function detectInstallation(
  definition: ToolDefinition,
  context: ToolContext,
): Promise<boolean> {
  for (const marker of definition.installMarkers) {
    if (await pathExists(await resolveHomeRelativePath(context, marker))) {
      return true;
    }
  }

  for (const appName of definition.appNames ?? []) {
    if (await appExists(context, appName)) {
      return true;
    }
  }

  for (const cliName of definition.cliNames ?? []) {
    if (await cliExists(context, cliName)) {
      return true;
    }
  }

  return false;
}

async function createToolConfigs(context: ToolContext): Promise<ToolConfig[]> {
  return Promise.all(
    TOOL_DEFINITIONS.map(async (definition) => {
      const installed = await detectInstallation(definition, context);
      return {
        id: definition.id,
        name: definition.name,
        color: definition.color,
        icon: definition.icon,
        paths: await Promise.all(
          definition.paths.map((item) => resolveSkillPath(context, item)),
        ),
        agentPaths: await Promise.all(
          definition.agentPaths.map((item) => resolveSkillPath(context, item)),
        ),
        isInstalled: () => installed,
      } satisfies ToolConfig;
    }),
  );
}

export async function getToolConfigs(): Promise<ToolConfig[]> {
  if (!toolConfigsPromise) {
    toolConfigsPromise = (async () => {
      const home = await getUserHomeDir();
      const xdgConfigHome = await join(home, ".config");
      return createToolConfigs({ home, xdgConfigHome });
    })();
  }

  return toolConfigsPromise;
}

export async function getInstalledToolConfigs(): Promise<ToolConfig[]> {
  const configs = await getToolConfigs();
  return configs.filter((config) => config.isInstalled());
}

export function resetToolConfigsCache(): void {
  toolConfigsPromise = null;
}
