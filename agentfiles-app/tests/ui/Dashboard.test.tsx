import { fireEvent, render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { DashboardView } from "../../src/components/views/Dashboard";
import type { SkillItem } from "../../src/lib/types";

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
    usage: overrides.usage,
    warnings: overrides.warnings,
    conflicts: overrides.conflicts,
  };
}

describe("DashboardView", () => {
  it("surfaces dashboard actions and dispatches callbacks", async () => {
    const onRefresh = vi.fn();
    const onUpdateSkills = vi.fn();
    const onScanSessions = vi.fn();
    const onPruneStale = vi.fn();
    const items = [
      createSkillItem({
        id: "alpha",
        name: "Alpha Skill",
        filePath: "/tmp/alpha/SKILL.md",
        isFavorite: true,
        usage: {
          uses: 4,
          lastUsed: "2026-04-01",
          daysSinceUsed: 1,
          isStale: false,
          isHeavy: true,
        },
      }),
      createSkillItem({
        id: "beta",
        name: "Beta Skill",
        filePath: "/tmp/beta/SKILL.md",
        usage: {
          uses: 1,
          lastUsed: "2026-01-01",
          daysSinceUsed: 92,
          isStale: true,
          isHeavy: false,
        },
      }),
    ];

    const { getByRole, getByText } = render(() => (
      <DashboardView
        hasSkillkit
        items={items}
        onPruneStale={onPruneStale}
        onRefresh={onRefresh}
        onScanSessions={onScanSessions}
        onUpdateSkills={onUpdateSkills}
        refreshPending={false}
      />
    ));

    expect(getByText("Risk flags")).toBeInTheDocument();
    expect(getByText("Stale")).toBeInTheDocument();

    await fireEvent.click(getByRole("button", { name: "Refresh scan" }));
    await fireEvent.click(getByRole("button", { name: "Update skills" }));
    await fireEvent.click(getByRole("button", { name: "Scan sessions" }));
    await fireEvent.click(getByRole("button", { name: "Prune stale" }));

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(onUpdateSkills).toHaveBeenCalledTimes(1);
    expect(onScanSessions).toHaveBeenCalledTimes(1);
    expect(onPruneStale).toHaveBeenCalledTimes(1);
  });
});
