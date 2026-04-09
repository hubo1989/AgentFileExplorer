import { createMemo, createSignal, For, Show } from "solid-js";
import { UI_STRINGS } from "../../lib/strings";
import type { SkillItem, SkillSortMode, ToolConfig } from "../../lib/types";
import { Icon } from "../ui/Icon";

type StatusFilter = "all" | "stale" | "heavy" | "oversized" | "conflict";

interface SkillListProps {
  items: SkillItem[];
  searchQuery: string;
  selectedId: string | null;
  sortMode: SkillSortMode;
  toolConfigs?: ToolConfig[];
  onSearchChange: (query: string) => void;
  onSelect: (item: SkillItem) => void;
  onSortChange: (mode: SkillSortMode) => void;
}

const STATUS_OPTIONS: Array<{ id: StatusFilter; label: string }> = [
  { id: "all", label: UI_STRINGS.list.all },
  { id: "stale", label: UI_STRINGS.list.stale },
  { id: "heavy", label: UI_STRINGS.list.heavy },
  { id: "oversized", label: UI_STRINGS.list.oversized },
  { id: "conflict", label: UI_STRINGS.list.conflict },
];

function matchesStatus(item: SkillItem, status: StatusFilter): boolean {
  switch (status) {
    case "stale":
      return Boolean(item.usage?.isStale);
    case "heavy":
      return Boolean(item.usage?.isHeavy);
    case "oversized":
      return Boolean(item.warnings?.oversized);
    case "conflict":
      return Boolean(item.conflicts && item.conflicts.length > 0);
    default:
      return true;
  }
}

export function SkillList(props: SkillListProps) {
  const [statusFilter, setStatusFilter] = createSignal<StatusFilter>("all");
  const [menuOpen, setMenuOpen] = createSignal(false);

  const visibleItems = createMemo(() =>
    props.items.filter((item) => matchesStatus(item, statusFilter())),
  );

  const toolMap = createMemo(
    () =>
      new Map((props.toolConfigs ?? []).map((tool) => [tool.id, tool] as const)),
  );

  function toggleSort(): void {
    props.onSortChange(props.sortMode === "name" ? "usage" : "name");
  }

  return (
    <section class="af-list-panel">
      <div class="af-list-toolbar">
        <label class="af-search-field">
          <Icon name="layers" size={14} />
          <input
            type="search"
            value={props.searchQuery}
            placeholder={UI_STRINGS.list.searchPlaceholder}
            onInput={(event) => props.onSearchChange(event.currentTarget.value)}
          />
        </label>
        <div class="af-list-toolbar-actions">
          <div class="af-toolbar-menu">
            <button
              type="button"
              class={`af-icon-button${menuOpen() ? " is-active" : ""}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen()}
              aria-label={UI_STRINGS.list.filter}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Icon name="filter" size={16} />
            </button>
            <Show when={menuOpen()}>
              <div class="af-filter-menu" role="menu">
                <For each={STATUS_OPTIONS}>
                  {(option) => (
                    <button
                      type="button"
                      class={`af-filter-option${
                        statusFilter() === option.id ? " is-active" : ""
                      }`}
                      role="menuitemradio"
                      aria-checked={statusFilter() === option.id}
                      onClick={() => {
                        setStatusFilter(option.id);
                        setMenuOpen(false);
                      }}
                    >
                      {option.label}
                    </button>
                  )}
                </For>
              </div>
            </Show>
          </div>

          <button
            type="button"
            class="af-icon-button"
            aria-label={
              props.sortMode === "name"
                ? UI_STRINGS.list.sortByUsage
                : UI_STRINGS.list.sortByName
            }
            onClick={toggleSort}
          >
            <Icon
              name={
                props.sortMode === "name"
                  ? "arrow-down-wide-narrow"
                  : "arrow-down-a-z"
              }
              size={16}
            />
          </button>
        </div>
      </div>

      <Show when={statusFilter() !== "all"}>
        <div class="af-active-filter">
          <span>
            {STATUS_OPTIONS.find((option) => option.id === statusFilter())?.label}
          </span>
          <button type="button" onClick={() => setStatusFilter("all")}>
            {UI_STRINGS.list.clearFilter}
          </button>
        </div>
      </Show>

      <Show
        when={visibleItems().length > 0}
        fallback={<div class="af-list-empty">{UI_STRINGS.list.empty}</div>}
      >
        <div class="af-skill-list">
          <For each={visibleItems()}>
            {(item) => {
              const toolChips = item.tools
                .map((toolId) => toolMap().get(toolId)?.name ?? toolId)
                .slice(0, 3);

              return (
                <button
                  type="button"
                  class={`af-skill-card${
                    props.selectedId === item.id ? " is-selected" : ""
                  }`}
                  aria-label={item.name}
                  onClick={() => props.onSelect(item)}
                >
                  <div class="af-skill-card-header">
                    <div>
                      <strong>{item.name}</strong>
                      <Show when={item.description}>
                        <p>{item.description}</p>
                      </Show>
                    </div>
                    <Show when={item.isFavorite}>
                      <span class="af-skill-favorite">
                        <Icon name="star" size={14} />
                      </span>
                    </Show>
                  </div>

                  <div class="af-skill-card-meta">
                    <span class={`af-pill af-pill-type af-pill-${item.type}`}>
                      {item.type}
                    </span>
                    <For each={toolChips}>
                      {(toolName) => <span class="af-pill af-pill-tool">{toolName}</span>}
                    </For>
                    <Show when={item.usage?.uses}>
                      <span class="af-pill af-pill-usage">{item.usage?.uses}</span>
                    </Show>
                    <Show when={item.usage?.isStale}>
                      <span class="af-pill af-pill-stale">stale</span>
                    </Show>
                    <Show when={item.usage?.isHeavy}>
                      <span class="af-pill af-pill-heavy">heavy</span>
                    </Show>
                    <Show when={item.warnings?.oversized}>
                      <span class="af-pill af-pill-warn">oversized</span>
                    </Show>
                    <Show when={item.conflicts && item.conflicts.length > 0}>
                      <span class="af-pill af-pill-conflict">conflict</span>
                    </Show>
                  </div>
                </button>
              );
            }}
          </For>
        </div>
      </Show>
    </section>
  );
}
