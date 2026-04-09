import { describe, expect, it } from "vitest";
import {
  pruneItemFromSettings,
  resolveDeletionTarget,
} from "../../src/lib/catalogActions";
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

describe("catalogActions", () => {
  it("resolves directory deletion for SKILL.md entries and file deletion for flat entries", () => {
    const skillItem = createSkillItem({
      id: "alpha",
      name: "Alpha Skill",
      filePath: "/Users/hubo/.claude/skills/alpha/SKILL.md",
      dirPath: "/Users/hubo/.claude/skills/alpha",
    });
    const commandItem = createSkillItem({
      id: "cmd",
      name: "Gamma Command",
      type: "command",
      filePath: "/Users/hubo/.claude/commands/gamma.md",
      dirPath: "/Users/hubo/.claude/commands",
    });

    expect(resolveDeletionTarget(skillItem)).toEqual({
      mode: "directory",
      path: "/Users/hubo/.claude/skills/alpha",
    });
    expect(resolveDeletionTarget(commandItem)).toEqual({
      mode: "file",
      path: "/Users/hubo/.claude/commands/gamma.md",
    });
  });

  it("refuses paths outside known skill roots and prunes deleted ids from settings", () => {
    const externalItem = createSkillItem({
      id: "rogue",
      name: "Rogue Skill",
      filePath: "/Users/hubo/Documents/rogue.md",
      dirPath: "/Users/hubo/Documents",
    });

    expect(resolveDeletionTarget(externalItem)).toBeNull();

    const nextSettings = pruneItemFromSettings("alpha", {
      ...DEFAULT_SETTINGS,
      favorites: ["alpha", "beta"],
      collections: {
        Core: ["alpha", "beta"],
        Empty: ["alpha"],
      },
    });

    expect(nextSettings.favorites).toEqual(["beta"]);
    expect(nextSettings.collections).toEqual({
      Core: ["beta"],
    });
  });
});
