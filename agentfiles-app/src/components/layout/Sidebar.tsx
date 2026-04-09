import { createMemo, For, Show } from "solid-js";
import { UI_STRINGS } from "../../lib/strings";
import type { AppView, SidebarFilter, SkillItem, ToolConfig } from "../../lib/types";
import { Icon } from "../ui/Icon";

interface SidebarProps {
  activeFilter: SidebarFilter;
  activeView: AppView;
  allItems: SkillItem[];
  hasSkillkit: boolean;
  projectCounts: Map<string, number>;
  toolCounts: Map<string, number>;
  toolConfigs: ToolConfig[];
  typeCounts: Map<string, number>;
  onFilterSelect: (filter: SidebarFilter) => void;
  onViewSelect: (view: AppView) => void;
}

interface FilterLink {
  count?: number;
  filter: SidebarFilter;
  icon: string;
  label: string;
}

function isActiveFilter(current: SidebarFilter, candidate: SidebarFilter): boolean {
  if (current.kind !== candidate.kind) {
    return false;
  }

  switch (candidate.kind) {
    case "tool":
      return current.toolId === candidate.toolId;
    case "type":
      return current.type === candidate.type;
    case "collection":
      return current.name === candidate.name;
    case "project":
      return current.project === candidate.project;
    default:
      return true;
  }
}

export function Sidebar(props: SidebarProps) {
  const collections = createMemo(() => {
    const counts = new Map<string, number>();
    for (const item of props.allItems) {
      for (const collection of item.collections) {
        counts.set(collection, (counts.get(collection) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort(([left], [right]) =>
      left.localeCompare(right),
    );
  });

  const libraryLinks = createMemo<FilterLink[]>(() => [
    {
      filter: { kind: "all" },
      icon: "layers",
      label: UI_STRINGS.sidebar.allSkills,
      count: props.allItems.length,
    },
    {
      filter: { kind: "favorites" },
      icon: "star",
      label: UI_STRINGS.sidebar.favorites,
      count: props.allItems.filter((item) => item.isFavorite).length,
    },
  ]);

  const typeLinks = createMemo<FilterLink[]>(() => {
    const types = [
      { type: "skill", label: "Skills", icon: "sparkles" },
      { type: "command", label: "Commands", icon: "terminal" },
      { type: "agent", label: "Agents", icon: "bot" },
      { type: "rule", label: "Rules", icon: "scroll-text" },
      { type: "memory", label: "Memories", icon: "file-text" },
    ] as const;

    return types
      .filter((entry) => (props.typeCounts.get(entry.type) ?? 0) > 0)
      .map((entry) => ({
        filter: { kind: "type", type: entry.type },
        icon: entry.icon,
        label: entry.label,
        count: props.typeCounts.get(entry.type) ?? 0,
      }));
  });

  const toolLinks = createMemo(() =>
    props.toolConfigs.filter(
      (tool) => tool.isInstalled() && (props.toolCounts.get(tool.id) ?? 0) > 0,
    ),
  );

  const projectLinks = createMemo(() =>
    Array.from(props.projectCounts.entries()).sort(([left], [right]) =>
      left.localeCompare(right),
    ),
  );

  function handleFilter(filter: SidebarFilter): void {
    props.onViewSelect("browse");
    props.onFilterSelect(filter);
  }

  return (
    <aside class="af-sidebar">
      <div class="af-sidebar-brand">
        <p class="af-sidebar-eyebrow">{UI_STRINGS.app.eyebrow}</p>
        <h2>AgentFiles</h2>
        <p>Phase 3 shifts the migration from a lab bench into a usable desktop flow.</p>
      </div>

      <div class="af-sidebar-sections">
        <section class="af-sidebar-section">
          <h3>{UI_STRINGS.sidebar.library}</h3>
          <For each={libraryLinks()}>
            {(link) => (
              <button
                type="button"
                class={`af-sidebar-link${
                  props.activeView === "browse" &&
                  isActiveFilter(props.activeFilter, link.filter)
                    ? " is-active"
                    : ""
                }`}
                aria-label={link.label}
                onClick={() => handleFilter(link.filter)}
              >
                <span class="af-sidebar-link-copy">
                  <Icon name={link.icon as never} size={16} />
                  <span>{link.label}</span>
                </span>
                <Show when={link.count !== undefined}>
                  <span class="af-sidebar-count">{link.count}</span>
                </Show>
              </button>
            )}
          </For>

          <button
            type="button"
            class={`af-sidebar-link${props.activeView === "dashboard" ? " is-active" : ""}`}
            aria-label={UI_STRINGS.sidebar.dashboard}
            onClick={() => props.onViewSelect("dashboard")}
          >
            <span class="af-sidebar-link-copy">
              <Icon name="chart-bar" size={16} />
              <span>{UI_STRINGS.sidebar.dashboard}</span>
            </span>
          </button>

          <button
            type="button"
            class={`af-sidebar-link${props.activeView === "marketplace" ? " is-active" : ""}`}
            aria-label={UI_STRINGS.sidebar.marketplace}
            onClick={() => props.onViewSelect("marketplace")}
          >
            <span class="af-sidebar-link-copy">
              <Icon name="shopping-bag" size={16} />
              <span>{UI_STRINGS.sidebar.marketplace}</span>
            </span>
          </button>

          <button
            type="button"
            class={`af-sidebar-link${props.activeView === "conversations" ? " is-active" : ""}`}
            aria-label="Conversations"
            onClick={() => props.onViewSelect("conversations")}
          >
            <span class="af-sidebar-link-copy">
              <Icon name="message-circle" size={16} />
              <span>Conversations</span>
            </span>
          </button>
        </section>

        <Show when={typeLinks().length > 0}>
          <section class="af-sidebar-section">
            <h3>{UI_STRINGS.sidebar.types}</h3>
            <For each={typeLinks()}>
              {(link) => (
                <button
                  type="button"
                  class={`af-sidebar-link${
                    props.activeView === "browse" &&
                    isActiveFilter(props.activeFilter, link.filter)
                      ? " is-active"
                      : ""
                  }`}
                  aria-label={link.label}
                  onClick={() => handleFilter(link.filter)}
                >
                  <span class="af-sidebar-link-copy">
                    <Icon name={link.icon as never} size={16} />
                    <span>{link.label}</span>
                  </span>
                  <span class="af-sidebar-count">{link.count}</span>
                </button>
              )}
            </For>
          </section>
        </Show>

        <Show when={toolLinks().length > 0}>
          <section class="af-sidebar-section">
            <h3>{UI_STRINGS.sidebar.tools}</h3>
            <For each={toolLinks()}>
              {(tool) => (
                <button
                  type="button"
                  class={`af-sidebar-link${
                    props.activeView === "browse" &&
                    isActiveFilter(props.activeFilter, {
                      kind: "tool",
                      toolId: tool.id,
                    })
                      ? " is-active"
                      : ""
                  }`}
                  aria-label={tool.name}
                  onClick={() => handleFilter({ kind: "tool", toolId: tool.id })}
                >
                  <span class="af-sidebar-link-copy">
                    <Icon toolId={tool.id} name={tool.icon as never} size={16} />
                    <span>{tool.name}</span>
                  </span>
                  <span class="af-sidebar-count">{props.toolCounts.get(tool.id) ?? 0}</span>
                </button>
              )}
            </For>
          </section>
        </Show>

        <Show when={projectLinks().length > 0}>
          <section class="af-sidebar-section">
            <h3>{UI_STRINGS.sidebar.projects}</h3>
            <For each={projectLinks()}>
              {([project, count]) => (
                <button
                  type="button"
                  class={`af-sidebar-link${
                    props.activeView === "browse" &&
                    isActiveFilter(props.activeFilter, {
                      kind: "project",
                      project,
                    })
                      ? " is-active"
                      : ""
                  }`}
                  aria-label={project}
                  onClick={() => handleFilter({ kind: "project", project })}
                >
                  <span class="af-sidebar-link-copy">
                    <Icon
                      name={project === "global" ? "folder" : "folder-git-2"}
                      size={16}
                    />
                    <span>{project}</span>
                  </span>
                  <span class="af-sidebar-count">{count}</span>
                </button>
              )}
            </For>
          </section>
        </Show>

        <section class="af-sidebar-section">
          <h3>{UI_STRINGS.sidebar.collections}</h3>
          <Show
            when={collections().length > 0}
            fallback={
              <p class="af-sidebar-empty">{UI_STRINGS.sidebar.noCollections}</p>
            }
          >
            <For each={collections()}>
              {([collection, count]) => (
                <button
                  type="button"
                  class={`af-sidebar-link${
                    props.activeView === "browse" &&
                    isActiveFilter(props.activeFilter, {
                      kind: "collection",
                      name: collection,
                    })
                      ? " is-active"
                      : ""
                  }`}
                  aria-label={collection}
                  onClick={() =>
                    handleFilter({ kind: "collection", name: collection })
                  }
                >
                  <span class="af-sidebar-link-copy">
                    <Icon name="folder" size={16} />
                    <span>{collection}</span>
                  </span>
                  <span class="af-sidebar-count">{count}</span>
                </button>
              )}
            </For>
          </Show>
        </section>
      </div>

      <Show when={!props.hasSkillkit}>
        <section class="af-skillkit-cta">
          <div class="af-skillkit-title-row">
            <Icon name="chart-bar" size={18} />
            <strong>{UI_STRINGS.sidebar.unlockAnalytics}</strong>
          </div>
          <p>{UI_STRINGS.sidebar.unlockAnalyticsCopy}</p>
          <code>npm i -g skillkit</code>
          <a
            href="https://www.npmjs.com/package/skillkit"
            target="_blank"
            rel="noreferrer"
          >
            {UI_STRINGS.sidebar.learnMore}
          </a>
        </section>
      </Show>
    </aside>
  );
}
