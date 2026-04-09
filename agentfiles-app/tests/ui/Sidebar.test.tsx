import { fireEvent, render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { Sidebar } from "../../src/components/layout/Sidebar";
import type { SkillItem, ToolConfig } from "../../src/lib/types";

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

const TOOL_CONFIGS: ToolConfig[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    color: "#f97316",
    icon: "brain",
    paths: [],
    agentPaths: [],
    isInstalled: () => true,
  },
  {
    id: "codex",
    name: "Codex",
    color: "#22c55e",
    icon: "book",
    paths: [],
    agentPaths: [],
    isInstalled: () => true,
  },
];

describe("Sidebar", () => {
  it("renders browse sections and routes clicks to filter or view handlers", async () => {
    const onFilterSelect = vi.fn();
    const onViewSelect = vi.fn();
    const items = [
      createSkillItem({
        id: "alpha",
        name: "Alpha Skill",
        filePath: "/Users/hubo/Projects/Atlas/.claude/skills/alpha/SKILL.md",
        collections: ["Core"],
        isFavorite: true,
      }),
      createSkillItem({
        id: "beta",
        name: "Beta Agent",
        filePath: "/Users/hubo/.codex/agents/beta.md",
        type: "agent",
        tools: ["codex"],
      }),
    ];

    const { getByRole, getByText } = render(() => (
      <Sidebar
        activeFilter={{ kind: "all" }}
        activeView="browse"
        allItems={items}
        hasSkillkit={false}
        projectCounts={new Map([["Atlas", 1]])}
        toolCounts={new Map([
          ["claude-code", 1],
          ["codex", 1],
        ])}
        toolConfigs={TOOL_CONFIGS}
        typeCounts={new Map([
          ["skill", 1],
          ["agent", 1],
        ])}
        onFilterSelect={onFilterSelect}
        onViewSelect={onViewSelect}
      />
    ));

    expect(getByText("Library")).toBeInTheDocument();
    expect(getByText("Types")).toBeInTheDocument();
    expect(getByText("Projects")).toBeInTheDocument();
    expect(getByText("Collections")).toBeInTheDocument();
    expect(getByText("Unlock analytics")).toBeInTheDocument();

    await fireEvent.click(getByRole("button", { name: "Favorites" }));
    expect(onFilterSelect).toHaveBeenCalledWith({ kind: "favorites" });
    expect(onViewSelect).toHaveBeenCalledWith("browse");

    await fireEvent.click(getByRole("button", { name: "Dashboard" }));
    expect(onViewSelect).toHaveBeenCalledWith("dashboard");

    await fireEvent.click(getByRole("button", { name: "Atlas" }));
    expect(onFilterSelect).toHaveBeenCalledWith({
      kind: "project",
      project: "Atlas",
    });

    await fireEvent.click(getByRole("button", { name: "Core" }));
    expect(onFilterSelect).toHaveBeenCalledWith({
      kind: "collection",
      name: "Core",
    });
  });
});
