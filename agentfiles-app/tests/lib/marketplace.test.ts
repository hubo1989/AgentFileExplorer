import { describe, expect, it, vi } from "vitest";
import {
  fetchSkillContent,
  formatInstalls,
  installSkill,
  searchSkills,
  updateAllSkills,
} from "../../src/lib/marketplace";

describe("marketplace", () => {
  it("annotates installed marketplace results from the lock snapshot", async () => {
    const result = await searchSkills("react", {
      fetchJson: async () => ({
        skills: [
          {
            id: "1",
            skillId: "owner/react-helper",
            name: "React Helper",
            installs: 12,
            source: "owner/repo",
          },
          {
            id: "2",
            skillId: "owner/next-helper",
            name: "Next Helper",
            installs: 8,
            source: "owner/repo",
          },
        ],
      }),
      getInstalledNames: async () => new Set(["React Helper"]),
    });

    expect(result).toEqual([
      expect.objectContaining({ name: "React Helper", installed: true }),
      expect.objectContaining({ name: "Next Helper", installed: false }),
    ]);
  });

  it("chooses the best github skill path candidate before fetching content", async () => {
    const fetchText = vi.fn(async (url: string) => url);

    const content = await fetchSkillContent(
      "portel-dev/ncp",
      "portel-react-helper",
      "portel-dev/react-helper",
      {
        getRepoTree: async () => ({
          branch: "main",
          files: [
            "skills/react-helper/SKILL.md",
            "skills/other/SKILL.md",
          ],
        }),
        fetchText,
      },
    );

    expect(fetchText).toHaveBeenCalledWith(
      "https://raw.githubusercontent.com/portel-dev/ncp/main/skills/react-helper/SKILL.md",
    );
    expect(content).toContain("skills/react-helper/SKILL.md");
  });

  it("uses the resolved runner alias for install and parses update counts", async () => {
    const executeRunner = vi.fn(async (_runner: string, _args: string[]) => ({
      success: true,
      output: "Updated 3 skills\nDone",
    }));

    const installResult = await installSkill(
      "owner/repo",
      ["codex", "cursor"],
      { runner: "auto", global: true },
      {
        detectBunx: async () => true,
        executeRunner,
      },
    );

    const updateResult = await updateAllSkills("auto", {
      detectBunx: async () => false,
      executeRunner,
    });

    expect(executeRunner).toHaveBeenNthCalledWith(1, "skills-bunx", [
      "skills",
      "add",
      "owner/repo",
      "-a",
      "codex",
      "cursor",
      "-g",
      "-y",
    ]);
    expect(executeRunner).toHaveBeenNthCalledWith(2, "skills-npx", [
      "skills",
      "update",
    ]);
    expect(installResult.success).toBe(true);
    expect(updateResult.count).toBe(3);
  });

  it("formats install counts for marketplace cards", () => {
    expect(formatInstalls(999)).toBe("999");
    expect(formatInstalls(1_500)).toBe("1.5K");
    expect(formatInstalls(2_300_000)).toBe("2.3M");
  });
});
