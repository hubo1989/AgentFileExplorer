import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type SkillItem } from "../../src/lib/types";
import {
  extractName,
  hashPath,
  mergeScannedItems,
  parseFrontmatter,
} from "../../src/lib/legacy/scannerCore";

const FIXTURE_ROOT = resolve(
  process.cwd(),
  "tests/fixtures/sample-skills",
);

async function readFixture(path: string): Promise<string> {
  return readFile(resolve(FIXTURE_ROOT, path), "utf-8");
}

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

describe("scannerCore", () => {
  it("parses frontmatter from a directory SKILL.md fixture", async () => {
    const raw = await readFixture("directory-with-skillmd/alpha/SKILL.md");

    const parsed = parseFrontmatter(raw);

    expect(parsed.frontmatter).toMatchObject({
      name: "Alpha Skill",
      description: "A directory-style skill fixture",
    });
    expect(parsed.content).toContain("# Alpha Skill");
  });

  it("falls back to raw content when frontmatter is invalid", () => {
    const raw = "---\nname: [oops\n---\n# Broken";

    const parsed = parseFrontmatter(raw);

    expect(parsed.frontmatter).toEqual({});
    expect(parsed.content).toBe(raw);
  });

  it("extracts names consistently across all supported scan patterns", async () => {
    const directoryRaw = await readFixture("directory-with-skillmd/alpha/SKILL.md");
    const flatRaw = await readFixture("flat-md/release-notes.md");
    const mdcRaw = await readFixture("mdc/policy.mdc");

    const directoryParsed = parseFrontmatter(directoryRaw);
    const flatParsed = parseFrontmatter(flatRaw);
    const mdcParsed = parseFrontmatter(mdcRaw);

    expect(
      extractName(
        directoryParsed.frontmatter,
        directoryParsed.content,
        "/tmp/alpha/SKILL.md",
        "directory-with-skillmd",
      ),
    ).toBe("Alpha Skill");
    expect(
      extractName(
        flatParsed.frontmatter,
        flatParsed.content,
        "/tmp/release-notes.md",
        "flat-md",
      ),
    ).toBe("release-notes");
    expect(
      extractName(
        mdcParsed.frontmatter,
        mdcParsed.content,
        "/tmp/policy.mdc",
        "mdc",
      ),
    ).toBe("policy");
  });

  it("keeps hash generation stable for migration-sensitive IDs", () => {
    expect(hashPath("/Users/hubo/.claude/skills/example/SKILL.md")).toBe(
      "d2c592e5f94a",
    );
  });

  it("deduplicates by id first, then by name, while merging tool ownership", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      favorites: ["same-id"],
      collections: {
        Core: ["same-id"],
      },
    };

    const sameId = createSkillItem({
      id: "same-id",
      name: "Shared Skill",
      filePath: "/tmp/one/SKILL.md",
    });
    const sameName = createSkillItem({
      id: "other-id",
      name: "Shared Skill",
      filePath: "/tmp/two/SKILL.md",
    });

    const merged = mergeScannedItems(
      [
        { item: sameId, toolId: "claude-code" },
        { item: sameId, toolId: "codex" },
        { item: sameName, toolId: "cursor" },
      ],
      settings,
    );

    expect(merged.size).toBe(1);
    const item = merged.get("same-id");
    expect(item?.tools.sort()).toEqual(["claude-code", "codex", "cursor"]);
    expect(item?.isFavorite).toBe(true);
    expect(item?.collections).toEqual(["Core"]);
  });
});
