import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type SkillItem } from "../../src/lib/types";
import {
  computeFilteredItems,
  getProjectName,
  toggleFavoriteState,
} from "../../src/lib/legacy/storeCore";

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

describe("storeCore", () => {
  const items = [
    createSkillItem({
      id: "1",
      name: "Alpha Skill",
      filePath: "/Users/hubo/Projects/One/.claude/skills/alpha/SKILL.md",
      isFavorite: true,
      collections: ["Core"],
      type: "skill",
      tools: ["claude-code"],
    }),
    createSkillItem({
      id: "2",
      name: "Beta Rule",
      filePath: "/Users/hubo/Projects/Two/.cursor/rules/beta.md",
      type: "rule",
      tools: ["cursor"],
    }),
    createSkillItem({
      id: "3",
      name: "Gamma Agent",
      filePath: "/Users/hubo/.codex/agents/gamma.md",
      type: "agent",
      tools: ["codex"],
    }),
  ];

  it("filters favorites, tool, type, collection, project and search query", () => {
    const home = "/Users/hubo/Projects";

    expect(
      computeFilteredItems(items, { kind: "favorites" }, "", home).map(
        (item) => item.id,
      ),
    ).toEqual(["1"]);
    expect(
      computeFilteredItems(items, { kind: "tool", toolId: "cursor" }, "", home).map(
        (item) => item.id,
      ),
    ).toEqual(["2"]);
    expect(
      computeFilteredItems(items, { kind: "type", type: "agent" }, "", home).map(
        (item) => item.id,
      ),
    ).toEqual(["3"]);
    expect(
      computeFilteredItems(items, { kind: "collection", name: "Core" }, "", home).map(
        (item) => item.id,
      ),
    ).toEqual(["1"]);
    expect(
      computeFilteredItems(items, { kind: "project", project: "Two" }, "", home).map(
        (item) => item.id,
      ),
    ).toEqual(["2"]);
    expect(
      computeFilteredItems(items, { kind: "all" }, "gamma", home).map(
        (item) => item.id,
      ),
    ).toEqual(["3"]);
  });

  it("supports usage-based sorting with name fallback", () => {
    const usageSorted = computeFilteredItems(
      [
        {
          ...items[0],
          usage: {
            uses: 3,
            lastUsed: "2026-04-01",
            daysSinceUsed: 1,
            isStale: false,
            isHeavy: false,
          },
        },
        {
          ...items[1],
          usage: {
            uses: 9,
            lastUsed: "2026-04-02",
            daysSinceUsed: 0,
            isStale: false,
            isHeavy: false,
          },
        },
        {
          ...items[2],
          usage: {
            uses: 9,
            lastUsed: "2026-03-01",
            daysSinceUsed: 32,
            isStale: true,
            isHeavy: false,
          },
        },
      ],
      { kind: "all" },
      "",
      "/Users/hubo/Projects",
      "usage",
    );

    expect(usageSorted.map((item) => item.id)).toEqual(["2", "3", "1"]);
  });

  it("derives project names using the legacy global/project split", () => {
    expect(
      getProjectName(
        "/Users/hubo/Projects/One/.claude/skills/alpha/SKILL.md",
        "/Users/hubo/Projects",
      ),
    ).toBe("One");
    expect(
      getProjectName("/Users/hubo/.codex/skills/global/SKILL.md", "/Users/hubo/Projects"),
    ).toBe("global");
  });

  it("toggles favorites while keeping settings in sync", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      favorites: [],
    };

    const added = toggleFavoriteState(items[1], settings);
    expect(added.item.isFavorite).toBe(true);
    expect(added.settings.favorites).toEqual(["2"]);

    const removed = toggleFavoriteState(
      { ...items[0], isFavorite: true },
      {
        ...DEFAULT_SETTINGS,
        favorites: ["1"],
      },
    );
    expect(removed.item.isFavorite).toBe(false);
    expect(removed.settings.favorites).toEqual([]);
  });
});
