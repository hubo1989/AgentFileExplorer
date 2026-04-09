import { fireEvent, render, within } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { SkillList } from "../../src/components/layout/SkillList";
import type { SkillItem, SkillSortMode } from "../../src/lib/types";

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

describe("SkillList", () => {
  it("applies status filters, propagates search, and toggles sorting", async () => {
    const onSearchChange = vi.fn();
    const onSortChange = vi.fn();
    const onSelect = vi.fn();
    const items = [
      createSkillItem({
        id: "alpha",
        name: "Alpha Skill",
        filePath: "/tmp/alpha/SKILL.md",
        usage: {
          uses: 2,
          lastUsed: "2026-04-01",
          daysSinceUsed: 1,
          isStale: false,
          isHeavy: false,
        },
      }),
      createSkillItem({
        id: "beta",
        name: "Beta Skill",
        filePath: "/tmp/beta/SKILL.md",
        usage: {
          uses: 9,
          lastUsed: "2026-02-01",
          daysSinceUsed: 60,
          isStale: true,
          isHeavy: true,
        },
      }),
      createSkillItem({
        id: "gamma",
        name: "Gamma Skill",
        filePath: "/tmp/gamma/SKILL.md",
        warnings: {
          oversized: true,
          longDesc: false,
          lineCount: 900,
          descChars: 10,
        },
      }),
    ];

    const TestHarness = () => {
      const [sortMode, setSortMode] = createSignal<SkillSortMode>("name");

      return (
        <SkillList
          items={items}
          searchQuery=""
          selectedId={null}
          sortMode={sortMode()}
          onSearchChange={onSearchChange}
          onSelect={onSelect}
          onSortChange={(mode) => {
            onSortChange(mode);
            setSortMode(mode);
          }}
        />
      );
    };

    const { getByPlaceholderText, getByRole, findByRole, queryByRole } = render(
      () => <TestHarness />,
    );

    await fireEvent.input(getByPlaceholderText("Search skills..."), {
      target: { value: "beta" },
    });
    expect(onSearchChange).toHaveBeenCalledWith("beta");

    await fireEvent.click(getByRole("button", { name: "Sort by usage" }));
    expect(onSortChange).toHaveBeenCalledWith("usage");

    await fireEvent.click(getByRole("button", { name: "Filter skills" }));
    await fireEvent.click(await findByRole("menuitemradio", { name: "Heavy" }));

    expect(getByRole("button", { name: "Beta Skill" })).toBeInTheDocument();
    expect(queryByRole("button", { name: "Alpha Skill" })).not.toBeInTheDocument();

    const betaCard = getByRole("button", { name: "Beta Skill" });
    expect(within(betaCard).getByText("heavy")).toBeInTheDocument();

    await fireEvent.click(betaCard);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "beta" }));
  });
});
