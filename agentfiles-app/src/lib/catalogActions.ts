import type { ChopsSettings, SkillItem } from "./types";

export interface DeleteTarget {
  mode: "directory" | "file";
  path: string;
}

const DELETABLE_ROOT_MARKERS = [
  "/.claude/skills/",
  "/.claude/commands/",
  "/.claude/agents/",
  "/.cursor/skills/",
  "/.cursor/rules/",
  "/.cursor/agents/",
  "/.codex/skills/",
  "/.codex/prompts/",
  "/.codex/agents/",
  "/.codex/memories/",
  "/.agents/skills/",
  "/.copilot/skills/",
  "/.codeium/windsurf/",
  "/.windsurf/rules/",
  "/.config/amp/skills/",
  "/.config/opencode/skills/",
  "/.pi/agent/skills/",
  "/.gemini/antigravity/skills/",
] as const;

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "");
}

function isSkillDirectoryItem(item: SkillItem): boolean {
  return normalizePath(item.filePath).endsWith("/SKILL.md");
}

function isUnderKnownRoot(path: string): boolean {
  return DELETABLE_ROOT_MARKERS.some((marker) => path.includes(marker));
}

export function resolveDeletionTarget(item: SkillItem): DeleteTarget | null {
  const filePath = normalizePath(item.filePath);
  const dirPath = normalizePath(item.dirPath);
  const targetPath = isSkillDirectoryItem(item) ? dirPath : filePath;
  const mode: DeleteTarget["mode"] = isSkillDirectoryItem(item) ? "directory" : "file";

  if (!targetPath || !isUnderKnownRoot(targetPath)) {
    return null;
  }

  if (DELETABLE_ROOT_MARKERS.some((marker) => targetPath.endsWith(marker.slice(0, -1)))) {
    return null;
  }

  return {
    mode,
    path: targetPath,
  };
}

export function pruneItemFromSettings(
  itemId: string,
  settings: ChopsSettings,
): ChopsSettings {
  const collections = Object.fromEntries(
    Object.entries(settings.collections)
      .map(([name, ids]) => [name, ids.filter((id) => id !== itemId)])
      .filter(([, ids]) => ids.length > 0),
  );

  return {
    ...settings,
    favorites: settings.favorites.filter((id) => id !== itemId),
    collections,
  };
}
