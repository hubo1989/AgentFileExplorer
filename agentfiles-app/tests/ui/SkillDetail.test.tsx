import { fireEvent, render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SkillDetail } from "../../src/components/layout/SkillDetail";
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
    content: overrides.content ?? "# Heading",
    frontmatter: overrides.frontmatter ?? {},
    lastModified: overrides.lastModified ?? Date.UTC(2026, 3, 2),
    fileSize: overrides.fileSize ?? 2048,
    isFavorite: overrides.isFavorite ?? false,
    collections: overrides.collections ?? [],
    usage: overrides.usage,
    warnings: overrides.warnings,
    conflicts: overrides.conflicts,
  };
}

describe("SkillDetail", () => {
  it("shows an empty state when nothing is selected", () => {
    const { getByText } = render(() => (
      <SkillDetail
        item={null}
        onDelete={vi.fn()}
        onSaveContent={vi.fn()}
        onToggleFavorite={vi.fn()}
      />
    ));

    expect(getByText("Select a skill to view")).toBeInTheDocument();
  });

  it("switches into edit mode and saves the updated content", async () => {
    const onToggleFavorite = vi.fn();
    const onSaveContent = vi.fn(async () => undefined);
    const item = createSkillItem({
      id: "alpha",
      name: "Alpha Skill",
      filePath: "/tmp/alpha/SKILL.md",
      isFavorite: true,
      frontmatter: {
        description: "Alpha description",
      },
      content: "# Alpha\n\nBody",
      usage: {
        uses: 7,
        lastUsed: "2026-04-01",
        daysSinceUsed: 1,
        isStale: false,
        isHeavy: true,
      },
      warnings: {
        oversized: true,
        longDesc: false,
        lineCount: 700,
        descChars: 64,
      },
    });

    const { getByRole, getByText } = render(() => (
      <SkillDetail
        item={item}
        onDelete={vi.fn()}
        onSaveContent={onSaveContent}
        onToggleFavorite={onToggleFavorite}
      />
    ));

    expect(getByText("Alpha Skill")).toBeInTheDocument();
    expect(getByText("oversized")).toBeInTheDocument();
    expect(getByText("heavy")).toBeInTheDocument();

    await fireEvent.click(getByRole("button", { name: "Toggle favorite" }));
    expect(onToggleFavorite).toHaveBeenCalledWith(item);

    await fireEvent.click(getByRole("button", { name: "Edit content" }));
    const editor = getByRole("textbox", { name: "Alpha Skill editor" });
    await fireEvent.input(editor, {
      target: { value: "# Alpha\n\nUpdated body" },
    });

    await fireEvent.click(getByRole("button", { name: "Save content" }));
    expect(onSaveContent).toHaveBeenCalledWith(item, "# Alpha\n\nUpdated body");
  });

  it("opens a confirmation dialog before deleting", async () => {
    const onDelete = vi.fn();
    const item = createSkillItem({
      id: "delete-me",
      name: "Delete Me",
      filePath: "/tmp/delete-me/SKILL.md",
    });

    const { getByRole, queryByRole } = render(() => (
      <SkillDetail
        item={item}
        onDelete={onDelete}
        onSaveContent={vi.fn()}
        onToggleFavorite={vi.fn()}
      />
    ));

    expect(queryByRole("dialog")).not.toBeInTheDocument();

    await fireEvent.click(getByRole("button", { name: "Delete skill" }));
    expect(getByRole("dialog", { name: "Remove skill" })).toBeInTheDocument();

    await fireEvent.click(getByRole("button", { name: "Remove skill" }));
    expect(onDelete).toHaveBeenCalledWith(item);
  });
});
