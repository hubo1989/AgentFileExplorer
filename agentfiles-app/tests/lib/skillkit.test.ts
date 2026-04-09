import { describe, expect, it } from "vitest";
import {
  formatLastUsed,
  getSkillConflicts,
  getSkillWarnings,
  getSkillkitStatsWithDaily,
  runSkillkitJson,
} from "../../src/lib/skillkit";

describe("skillkit", () => {
  it("extracts json payloads from noisy command output", async () => {
    const result = await runSkillkitJson("stats", {
      isAvailable: async () => true,
      executeCommand: async () => ({
        success: true,
        output: "Scanning complete\n{\"top_skills\":[]}",
      }),
    });

    expect(result).toEqual({ top_skills: [] });
  });

  it("maps stats-with-daily into stale and days-since-used semantics", async () => {
    const result = await getSkillkitStatsWithDaily({
      isAvailable: async () => true,
      now: () => new Date("2026-04-02T00:00:00Z").getTime(),
      executeCommand: async () => ({
        success: true,
        output: JSON.stringify({
          top_skills: [
            {
              name: "Alpha Skill",
              total: 7,
              daily: [
                { date: "2026-02-20", count: 2 },
                { date: "2026-03-31", count: 5 },
              ],
            },
          ],
        }),
      }),
    });

    expect(result.get("Alpha Skill")).toMatchObject({
      uses: 7,
      lastUsed: "2026-03-31",
      daysSinceUsed: 2,
      isStale: false,
      daily: [
        { date: "2026-02-20", count: 2 },
        { date: "2026-03-31", count: 5 },
      ],
    });
  });

  it("maps conflicts bidirectionally and normalizes warnings", async () => {
    const conflicts = await getSkillConflicts({
      isAvailable: async () => true,
      executeCommand: async () => ({
        success: true,
        output: JSON.stringify({
          pairs: [
            {
              skill_a: "Alpha Skill",
              skill_b: "Beta Skill",
              similarity: 0.88,
            },
          ],
        }),
      }),
    });

    const warnings = await getSkillWarnings({
      isAvailable: async () => true,
      executeCommand: async () => ({
        success: true,
        output: JSON.stringify({
          warnings: {
            oversized: [{ name: "Alpha Skill", lines: 520 }],
            long_descriptions: [{ name: "Beta Skill", chars: 1200 }],
          },
        }),
      }),
    });

    expect(conflicts.get("Alpha Skill")).toEqual([
      { skillName: "Beta Skill", similarity: 0.88 },
    ]);
    expect(conflicts.get("Beta Skill")).toEqual([
      { skillName: "Alpha Skill", similarity: 0.88 },
    ]);
    expect(warnings).toEqual({
      oversized: [{ name: "Alpha Skill", lines: 520 }],
      longDesc: [{ name: "Beta Skill", chars: 1200 }],
    });
  });

  it("formats relative last-used timestamps for the dashboard", () => {
    const now = new Date("2026-04-02T12:00:00Z").getTime();

    expect(formatLastUsed("2026-04-02T11:45:00Z", now)).toBe("15m ago");
    expect(formatLastUsed("2026-04-02T08:00:00Z", now)).toBe("4h ago");
    expect(formatLastUsed("2026-03-20T08:00:00Z", now)).toBe("13d ago");
    expect(formatLastUsed("2025-12-20T08:00:00Z", now)).toBe("3mo ago");
    expect(formatLastUsed(null, now)).toBe("never");
  });
});
