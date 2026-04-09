import { load } from "js-yaml";
import type { ChopsSettings, ScanPattern, SkillItem } from "../types";

export const IGNORED_FILES = new Set([
  "readme.md",
  "license",
  "license.md",
  "changelog.md",
  ".ds_store",
  "thumbs.db",
]);

export function parseFrontmatter(raw: string): {
  frontmatter: Record<string, unknown>;
  content: string;
} {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { frontmatter: {}, content: raw };
  }

  try {
    const parsed = load(match[1]);
    return {
      frontmatter:
        typeof parsed === "object" && parsed
          ? (parsed as Record<string, unknown>)
          : {},
      content: match[2],
    };
  } catch {
    return { frontmatter: {}, content: raw };
  }
}

export function extractName(
  frontmatter: Record<string, unknown>,
  content: string,
  filePath: string,
  pattern: ScanPattern,
): string {
  if (typeof frontmatter.name === "string" && frontmatter.name) {
    return frontmatter.name;
  }

  const segments = filePath.replace(/\\/g, "/").split("/");
  const fileName = segments.at(-1) ?? filePath;
  const name = fileName.replace(/\.[^.]+$/, "");

  if (name === "SKILL") {
    return segments.at(-2) ?? name;
  }

  if (pattern === "flat-md" || pattern === "mdc") {
    return name;
  }

  const h1 = content.match(/^#\s+(.+)$/m);
  return h1 ? h1[1].trim() : name;
}

export function mergeScannedItems(
  entries: Array<{ item: SkillItem; toolId: string }>,
  settings: ChopsSettings,
): Map<string, SkillItem> {
  const items = new Map<string, SkillItem>();
  const nameMap = new Map<string, string>();

  function addItem(item: SkillItem, toolId: string): void {
    const existingById = items.get(item.id);
    if (existingById) {
      if (!existingById.tools.includes(toolId)) {
        existingById.tools.push(toolId);
      }
      return;
    }

    const existingId = nameMap.get(item.name);
    if (existingId) {
      const existing = items.get(existingId);
      if (existing && !existing.tools.includes(toolId)) {
        existing.tools.push(toolId);
      }
      return;
    }

    item.isFavorite = settings.favorites.includes(item.id);
    for (const [collectionName, ids] of Object.entries(settings.collections)) {
      if (ids.includes(item.id)) {
        item.collections.push(collectionName);
      }
    }

    items.set(item.id, item);
    nameMap.set(item.name, item.id);
  }

  for (const { item, toolId } of entries) {
    addItem(structuredClone(item), toolId);
  }

  return items;
}
