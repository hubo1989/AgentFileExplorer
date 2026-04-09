import { describe, expect, it, vi } from "vitest";
import { createSkillStore } from "../../src/lib/store";
import { DEFAULT_SETTINGS, type SkillItem } from "../../src/lib/types";

function createSkillItem(
  overrides: Partial<SkillItem> & Pick<SkillItem, "id" | "name" | "filePath">,
): SkillItem {
  return {
    id: overrides.id,
    name: overrides.name,
    description: overrides.description ?? "",
    type: overrides.type ?? "skill",
    tools: overrides.tools ?? ["claude-code"],
    filePath: overrides.filePath,
    realPath: overrides.realPath ?? overrides.filePath,
    dirPath: overrides.dirPath ?? overrides.filePath.replace(/\/[^/]+$/, ""),
    content: overrides.content ?? "# Placeholder",
    frontmatter: overrides.frontmatter ?? {},
    lastModified: overrides.lastModified ?? 0,
    fileSize: overrides.fileSize ?? 0,
    isFavorite: overrides.isFavorite ?? false,
    collections: overrides.collections ?? [],
  };
}

describe("phase1 skill store", () => {
  it("refreshes from the async scanner and recomputes visible items", async () => {
    const scanner = vi.fn(async () => {
      const items = new Map<string, SkillItem>();
      items.set(
        "1",
        createSkillItem({
          id: "1",
          name: "Alpha Skill",
          filePath: "/Users/hubo/Projects/One/.claude/skills/alpha/SKILL.md",
          isFavorite: true,
        }),
      );
      items.set(
        "2",
        createSkillItem({
          id: "2",
          name: "Beta Agent",
          filePath: "/Users/hubo/.codex/agents/beta.md",
          type: "agent",
          tools: ["codex"],
        }),
      );
      return items;
    });

    const store = createSkillStore({
      scanAll: scanner,
    });

    await store.getState().refresh(DEFAULT_SETTINGS);

    expect(scanner).toHaveBeenCalledWith(DEFAULT_SETTINGS);
    expect(store.getState().allItems.map((item) => item.id)).toEqual(["1", "2"]);
    expect(store.getState().filteredItems.map((item) => item.id)).toEqual([
      "1",
      "2",
    ]);

    store.getState().setSearch("beta");
    expect(store.getState().filteredItems.map((item) => item.id)).toEqual(["2"]);

    store.getState().setSearch("");
    store.getState().setFilter({ kind: "favorites" });
    expect(store.getState().filteredItems.map((item) => item.id)).toEqual(["1"]);
  });

  it("hydrates skillkit metadata, usage sorting, and aggregate counts during refresh", async () => {
    const scanner = vi.fn(async () => {
      const items = new Map<string, SkillItem>();
      items.set(
        "alpha",
        createSkillItem({
          id: "alpha",
          name: "Alpha Skill",
          filePath: "/Users/hubo/Projects/One/.claude/skills/alpha/SKILL.md",
          dirPath: "/Users/hubo/Projects/One/.claude/skills/alpha",
          content: Array.from({ length: 520 }, () => "1234567890").join("\n"),
        }),
      );
      items.set(
        "beta",
        createSkillItem({
          id: "beta",
          name: "Beta Agent",
          filePath: "/Users/hubo/.codex/agents/beta.md",
          dirPath: "/Users/hubo/.codex/agents",
          type: "agent",
          tools: ["codex"],
          description: "short",
        }),
      );
      return items;
    });

    const store = createSkillStore({
      scanAll: scanner,
      isSkillkitAvailable: vi.fn(async () => true),
      getSkillkitStatsWithDaily: vi.fn(async () =>
        new Map([
          [
            "Alpha Skill",
            {
              uses: 3,
              lastUsed: "2026-04-01",
              daysSinceUsed: 1,
              isStale: false,
              isHeavy: false,
              daily: [{ date: "2026-04-01", count: 3 }],
            },
          ],
          [
            "Beta Agent",
            {
              uses: 9,
              lastUsed: "2026-04-02",
              daysSinceUsed: 0,
              isStale: false,
              isHeavy: false,
              daily: [{ date: "2026-04-02", count: 9 }],
            },
          ],
        ]),
      ),
      getSkillConflicts: vi.fn(async () =>
        new Map([
          [
            "Alpha Skill",
            [{ skillName: "Beta Agent", similarity: 0.88 }],
          ],
        ]),
      ),
      getSkillWarnings: vi.fn(async () => ({
        oversized: [{ name: "Alpha Skill", lines: 520 }],
        longDesc: [{ name: "Beta Agent", chars: 1200 }],
      })),
    });

    await store.getState().refresh({
      ...DEFAULT_SETTINGS,
      projectsHomeDir: "/Users/hubo/Projects",
    });

    expect(store.getState().hasSkillkit).toBe(true);
    expect(store.getState().items.get("alpha")?.usage).toMatchObject({
      uses: 3,
      isHeavy: true,
    });
    expect(store.getState().items.get("alpha")?.warnings).toEqual({
      oversized: true,
      longDesc: false,
      lineCount: 520,
      descChars: 0,
    });
    expect(store.getState().items.get("alpha")?.conflicts).toEqual([
      { skillName: "Beta Agent", similarity: 0.88 },
    ]);
    expect(store.getState().items.get("beta")?.warnings).toEqual({
      oversized: false,
      longDesc: true,
      lineCount: 1,
      descChars: 1200,
    });

    store.getState().setSort("usage");
    expect(store.getState().filteredItems.map((item) => item.id)).toEqual([
      "beta",
      "alpha",
    ]);
    expect(Array.from(store.getState().getToolCounts().entries())).toEqual([
      ["claude-code", 1],
      ["codex", 1],
    ]);
    expect(Array.from(store.getState().getTypeCounts().entries())).toEqual([
      ["skill", 1],
      ["agent", 1],
    ]);
    expect(Array.from(store.getState().getProjectCounts().entries())).toEqual([
      ["One", 1],
      ["global", 1],
    ]);
  });

  it("toggles favorites and keeps the in-memory settings snapshot aligned", () => {
    const store = createSkillStore();
    const item = createSkillItem({
      id: "fav-1",
      name: "Favorite Skill",
      filePath: "/tmp/favorite/SKILL.md",
    });

    store.setState({
      items: new Map([[item.id, item]]),
      filteredItems: [item],
      settings: DEFAULT_SETTINGS,
    });

    store.getState().toggleFavorite(item.id);

    expect(store.getState().items.get(item.id)?.isFavorite).toBe(true);
    expect(store.getState().settings.favorites).toEqual([item.id]);
  });
});
