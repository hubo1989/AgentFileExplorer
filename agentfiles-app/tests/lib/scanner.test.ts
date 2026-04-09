import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../../src/lib/types";
import {
  buildSkillItemsFromScan,
  hashPath,
  type ScannedSkillFile,
} from "../../src/lib/scanner";

describe("phase1 scanner", () => {
  it("keeps sha-256 ids aligned with the legacy canonical-path contract", async () => {
    await expect(
      hashPath("/Users/hubo/.claude/skills/example/SKILL.md"),
    ).resolves.toBe("d2c592e5f94a");
  });

  it("builds deduplicated skill items from scanned file payloads", async () => {
    const canonicalPath = "/private/tmp/alpha/SKILL.md";
    const favoriteId = await hashPath(canonicalPath);
    const settings = {
      ...DEFAULT_SETTINGS,
      favorites: [favoriteId],
      collections: {
        Core: [favoriteId],
      },
    };

    const scannedFiles: ScannedSkillFile[] = [
      {
        toolId: "claude-code",
        type: "skill",
        pattern: "directory-with-skillmd",
        filePath: "/tmp/alpha/SKILL.md",
        realPath: canonicalPath,
        dirPath: "/tmp/alpha",
        content: [
          "---",
          "name: Alpha Skill",
          "description: A directory-style skill",
          "---",
          "# Alpha Skill",
          "",
          "Body",
        ].join("\n"),
        lastModified: 100,
        fileSize: 120,
      },
      {
        toolId: "codex",
        type: "skill",
        pattern: "flat-md",
        filePath: "/tmp/other/alpha-skill.md",
        realPath: "/tmp/other/alpha-skill.md",
        dirPath: "/tmp/other",
        content: [
          "---",
          "name: Alpha Skill",
          "---",
          "# Alpha Skill",
          "",
          "Mirror copy",
        ].join("\n"),
        lastModified: 200,
        fileSize: 64,
      },
    ];

    const items = await buildSkillItemsFromScan(scannedFiles, settings);

    expect(items.size).toBe(1);
    const item = items.get(favoriteId);
    expect(item?.name).toBe("Alpha Skill");
    expect(item?.description).toBe("A directory-style skill");
    expect(item?.tools.sort()).toEqual(["claude-code", "codex"]);
    expect(item?.isFavorite).toBe(true);
    expect(item?.collections).toEqual(["Core"]);
  });
});
