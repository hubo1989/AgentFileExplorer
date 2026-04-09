import type {
  ChopsSettings,
  SidebarFilter,
  SkillItem,
  SkillSortMode,
} from "../types";

export interface SkillkitEnrichmentSnapshot {
  stats: Map<
    string,
    {
      uses: number;
      lastUsed: string | null;
      daysSinceUsed: number | null;
      isStale: boolean;
      isHeavy: boolean;
      daily?: Array<{ date: string; count: number }>;
    }
  >;
  conflicts: Map<string, Array<{ skillName: string; similarity: number }>>;
  warnings: {
    oversized: Array<{ name: string; lines: number }>;
    longDesc: Array<{ name: string; chars: number }>;
  };
}

export function getProjectName(
  filePath: string,
  projectsHomeDir: string,
): string {
  if (!projectsHomeDir || !filePath.startsWith(`${projectsHomeDir}/`)) {
    return "global";
  }

  const rest = filePath.slice(projectsHomeDir.length + 1);
  const parts = rest.split("/");
  if (parts.length > 1 && !parts[0].startsWith(".")) {
    return parts[0];
  }

  return "global";
}

function getUsageTimestamp(item: SkillItem): number {
  if (!item.usage?.lastUsed) {
    return 0;
  }

  const timestamp = new Date(item.usage.lastUsed).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function getLookupKeys(item: SkillItem): string[] {
  const dirName = item.dirPath.split("/").filter(Boolean).at(-1) ?? "";
  const baseName = item.name.toLowerCase().replace(/\s+/g, "-");
  return [...new Set([item.name, dirName, baseName].filter(Boolean))];
}

function findByLookupKey<T>(map: Map<string, T>, item: SkillItem): T | undefined {
  return getLookupKeys(item)
    .map((key) => map.get(key))
    .find((value) => value !== undefined);
}

export function sortSkillItems(
  items: SkillItem[],
  sortMode: SkillSortMode = "name",
): SkillItem[] {
  const result = items.slice();

  if (sortMode === "usage") {
    return result.sort((left, right) => {
      const usageDelta = (right.usage?.uses ?? -1) - (left.usage?.uses ?? -1);
      if (usageDelta !== 0) {
        return usageDelta;
      }

      const recentDelta = getUsageTimestamp(right) - getUsageTimestamp(left);
      if (recentDelta !== 0) {
        return recentDelta;
      }

      return left.name.localeCompare(right.name);
    });
  }

  return result.sort((left, right) => left.name.localeCompare(right.name));
}

export function computeFilteredItems(
  items: SkillItem[],
  filter: SidebarFilter,
  searchQuery: string,
  projectsHomeDir: string,
  sortMode: SkillSortMode = "name",
): SkillItem[] {
  let result = items.slice();

  switch (filter.kind) {
    case "favorites":
      result = result.filter((item) => item.isFavorite);
      break;
    case "tool":
      result = result.filter((item) => item.tools.includes(filter.toolId));
      break;
    case "type":
      result = result.filter((item) => item.type === filter.type);
      break;
    case "collection":
      result = result.filter((item) => item.collections.includes(filter.name));
      break;
    case "project":
      result = result.filter(
        (item) =>
          getProjectName(item.filePath, projectsHomeDir) === filter.project,
      );
      break;
  }

  if (searchQuery) {
    const query = searchQuery.toLowerCase();
    result = result.filter((item) => item.name.toLowerCase().includes(query));
  }

  return sortSkillItems(result, sortMode);
}

export function toggleFavoriteState(
  item: SkillItem,
  settings: ChopsSettings,
): {
  item: SkillItem;
  settings: ChopsSettings;
} {
  const nextItem = structuredClone(item);
  const nextSettings = structuredClone(settings);

  nextItem.isFavorite = !nextItem.isFavorite;
  if (nextItem.isFavorite) {
    if (!nextSettings.favorites.includes(nextItem.id)) {
      nextSettings.favorites.push(nextItem.id);
    }
  } else {
    nextSettings.favorites = nextSettings.favorites.filter(
      (favoriteId) => favoriteId !== nextItem.id,
    );
  }

  return { item: nextItem, settings: nextSettings };
}

export function countItemsByTool(items: SkillItem[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const tool of item.tools) {
      counts.set(tool, (counts.get(tool) ?? 0) + 1);
    }
  }

  return counts;
}

export function countItemsByType(items: SkillItem[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(item.type, (counts.get(item.type) ?? 0) + 1);
  }

  return counts;
}

export function countItemsByProject(
  items: SkillItem[],
  projectsHomeDir: string,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const project = getProjectName(item.filePath, projectsHomeDir);
    counts.set(project, (counts.get(project) ?? 0) + 1);
  }

  return counts;
}

export function enrichItemsWithSkillkit(
  items: Map<string, SkillItem>,
  snapshot: SkillkitEnrichmentSnapshot,
): Map<string, SkillItem> {
  const oversizedSet = new Set(snapshot.warnings.oversized.map((warning) => warning.name));
  const longDescSet = new Set(snapshot.warnings.longDesc.map((warning) => warning.name));
  const oversizedMap = new Map(
    snapshot.warnings.oversized.map((warning) => [warning.name, warning.lines]),
  );
  const longDescMap = new Map(
    snapshot.warnings.longDesc.map((warning) => [warning.name, warning.chars]),
  );

  return new Map(
    Array.from(items.entries()).map(([id, item]) => {
      const nextItem = structuredClone(item);
      const matchedStats = findByLookupKey(snapshot.stats, nextItem);
      const matchedConflicts = findByLookupKey(snapshot.conflicts, nextItem);
      const lineCount = nextItem.content.split("\n").length;
      const descChars = nextItem.description.length;

      if (matchedStats) {
        nextItem.usage = {
          ...matchedStats,
          isHeavy: nextItem.content.length > 5000,
        };
      } else {
        nextItem.usage = {
          uses: 0,
          lastUsed: null,
          daysSinceUsed: null,
          isStale: true,
          isHeavy: nextItem.content.length > 5000,
        };
      }

      nextItem.warnings = {
        oversized: oversizedSet.has(nextItem.name) || lineCount > 500,
        longDesc: longDescSet.has(nextItem.name) || descChars > 1024,
        lineCount: oversizedMap.get(nextItem.name) ?? lineCount,
        descChars: longDescMap.get(nextItem.name) ?? descChars,
      };
      nextItem.conflicts = matchedConflicts ?? [];

      return [id, nextItem];
    }),
  );
}
