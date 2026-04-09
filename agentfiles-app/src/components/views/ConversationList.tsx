import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { Search, Calendar, ArrowUpDown, X, Tag, MessageCircle, Clock, Loader2 } from "lucide-solid";
import type { ConversationStore } from "../../lib/conversations/store";
import type { ConversationItem } from "../../lib/types";

// ── UI Strings ──────────────────────────────────────────────────────

const STR = {
  searchPlaceholder: "Search conversations...",
  dateToday: "Today",
  date7d: "7 days",
  date30d: "30 days",
  date90d: "90 days",
  date180d: "180 days",
  dateAll: "All",
  sortDate: "Date",
  sortMessages: "Messages",
  groupToday: "Today",
  groupYesterday: "Yesterday",
  groupThisWeek: "This Week",
  groupEarlier: "Earlier",
  noResults: "No conversations found",
  loading: "Loading conversations...",
  clearTags: "Clear all",
  tagFilterPlaceholder: "Filter by tag...",
} as const;

// ── Date range option map ───────────────────────────────────────────

type DateRange = "all" | "today" | "7d" | "30d" | "90d" | "180d";

const DATE_RANGE_OPTIONS: { value: DateRange; label: string }[] = [
  { value: "today", label: STR.dateToday },
  { value: "7d", label: STR.date7d },
  { value: "30d", label: STR.date30d },
  { value: "90d", label: STR.date90d },
  { value: "180d", label: STR.date180d },
  { value: "all", label: STR.dateAll },
];

// ── Relative time helper ────────────────────────────────────────────

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

// ── Date grouping ───────────────────────────────────────────────────

type DateGroup = "today" | "yesterday" | "thisWeek" | "earlier";

function dateGroup(iso: string): DateGroup {
  const then = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = today.getTime() - then.getTime();
  const days = Math.floor(diff / 86400000);
  if (days < 0) return "today";
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return "thisWeek";
  return "earlier";
}

const GROUP_ORDER: DateGroup[] = ["today", "yesterday", "thisWeek", "earlier"];
const GROUP_LABELS: Record<DateGroup, string> = {
  today: STR.groupToday,
  yesterday: STR.groupYesterday,
  thisWeek: STR.groupThisWeek,
  earlier: STR.groupEarlier,
};

// ── Truncate helper ─────────────────────────────────────────────────

function truncate(text: string, maxLen: number): string {
  return text.length > maxLen ? text.slice(0, maxLen - 1) + "\u2026" : text;
}

// ── Props ───────────────────────────────────────────────────────────

export interface ConversationListProps {
  store: ConversationStore;
  onSelect: (uuid: string) => void;
  selectedUuid?: string;
}

// ── Component ───────────────────────────────────────────────────────

export function ConversationList(props: ConversationListProps) {
  // Bridge zustand store into SolidJS signals
  const [storeState, setStoreState] = createSignal(props.store.getState());

  onMount(() => {
    const unsubscribe = props.store.subscribe((state) => {
      setStoreState(state);
    });
    onCleanup(unsubscribe);
  });

  // Derived: grouped items
  const groupedItems = createMemo(() => {
    const items = storeState().filteredItems;
    const groups = new Map<DateGroup, ConversationItem[]>();
    for (const group of GROUP_ORDER) {
      groups.set(group, []);
    }
    for (const item of items) {
      const group = dateGroup(item.lastTimestamp);
      groups.get(group)!.push(item);
    }
    return groups;
  });

  // Derived: top 25 tags with counts
  const topTags = createMemo(() => {
    const counts = new Map<string, number>();
    const items = storeState().filteredItems;
    for (const item of items) {
      for (const tag of [...item.tags, ...item.customTags]) {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort(([, a], [, b]) => b - a)
      .slice(0, 25);
  });

  // Dropdown open state
  const [tagDropdownOpen, setTagDropdownOpen] = createSignal(false);
  const [dateDropdownOpen, setDateDropdownOpen] = createSignal(false);

  // Close dropdowns on outside click
  function closeDropdowns(): void {
    setTagDropdownOpen(false);
    setDateDropdownOpen(false);
  }

  // Current date range label
  const currentDateLabel = createMemo(() => {
    const range = storeState().dateRange;
    const option = DATE_RANGE_OPTIONS.find((o) => o.value === range);
    return option ? option.label : STR.dateAll;
  });

  return (
    <section class="af-view-panel af-conversation-list" onClick={closeDropdowns}>
      {/* Header */}
      <div class="af-view-header">
        <div>
          <p class="af-view-eyebrow">Conversations</p>
          <h2>Claude Code Sessions</h2>
        </div>
      </div>

      {/* Toolbar */}
      <div class="af-conv-toolbar">
        {/* Search */}
        <div class="af-conv-search">
          <Search size={16} class="af-conv-search-icon" />
          <input
            type="text"
            class="af-conv-search-input"
            placeholder={STR.searchPlaceholder}
            value={storeState().searchQuery}
            onInput={(e) => props.store.getState().setSearch(e.currentTarget.value)}
          />
        </div>

        {/* Date range dropdown */}
        <div class="af-conv-dropdown-wrap" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            class="af-conv-dropdown-btn"
            onClick={() => { setDateDropdownOpen(!dateDropdownOpen()); setTagDropdownOpen(false); }}
          >
            <Calendar size={14} />
            <span>{currentDateLabel()}</span>
          </button>
          <Show when={dateDropdownOpen()}>
            <ul class="af-conv-dropdown-menu">
              <For each={DATE_RANGE_OPTIONS}>
                {(option) => (
                  <li>
                    <button
                      type="button"
                      classList={{
                        "af-conv-dropdown-item": true,
                        "af-conv-dropdown-item--active": storeState().dateRange === option.value,
                      }}
                      onClick={() => {
                        props.store.getState().setDateRange(option.value);
                        setDateDropdownOpen(false);
                      }}
                    >
                      {option.label}
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </div>

        {/* Tag filter dropdown */}
        <div class="af-conv-dropdown-wrap" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            class="af-conv-dropdown-btn"
            onClick={() => { setTagDropdownOpen(!tagDropdownOpen()); setDateDropdownOpen(false); }}
          >
            <Tag size={14} />
            <span>Tags</span>
            <Show when={storeState().activeTags.length > 0}>
              <span class="af-conv-badge">{storeState().activeTags.length}</span>
            </Show>
          </button>
          <Show when={tagDropdownOpen()}>
            <ul class="af-conv-dropdown-menu af-conv-tag-menu">
              <Show when={topTags().length === 0} fallback={null}>
                <li class="af-conv-dropdown-empty">No tags found</li>
              </Show>
              <For each={topTags()}>
                {([tag, count]) => (
                  <li>
                    <button
                      type="button"
                      classList={{
                        "af-conv-dropdown-item": true,
                        "af-conv-dropdown-item--active": storeState().activeTags.includes(tag),
                      }}
                      onClick={() => props.store.getState().toggleTag(tag)}
                    >
                      <span>{tag}</span>
                      <span class="af-conv-tag-count">{count}</span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </div>

        {/* Sort toggle */}
        <button
          type="button"
          class="af-conv-sort-btn"
          onClick={() => {
            const next = storeState().sort === "date" ? "messages" : "date";
            props.store.getState().setSort(next);
          }}
          title={storeState().sort === "date" ? STR.sortMessages : STR.sortDate}
        >
          <ArrowUpDown size={14} />
          <span>{storeState().sort === "date" ? STR.sortDate : STR.sortMessages}</span>
        </button>
      </div>

      {/* Active tag pills */}
      <Show when={storeState().activeTags.length > 0}>
        <div class="af-conv-active-tags">
          <For each={storeState().activeTags}>
            {(tag) => (
              <span class="af-conv-tag-pill">
                {tag}
                <button
                  type="button"
                  class="af-conv-tag-pill-remove"
                  onClick={() => props.store.getState().toggleTag(tag)}
                >
                  <X size={12} />
                </button>
              </span>
            )}
          </For>
          <button
            type="button"
            class="af-conv-clear-tags"
            onClick={() => props.store.getState().clearTags()}
          >
            {STR.clearTags}
          </button>
        </div>
      </Show>

      {/* Loading state */}
      <Show when={storeState().loading}>
        <div class="af-conv-loading">
          <Loader2 size={24} class="af-conv-spinner" />
          <span>{STR.loading}</span>
        </div>
      </Show>

      {/* Card groups */}
      <Show when={!storeState().loading}>
        <div class="af-conv-groups">
          <For each={GROUP_ORDER}>
            {(group) => {
              const items = () => groupedItems().get(group) ?? [];
              return (
                <Show when={items().length > 0}>
                  <div class="af-conv-group">
                    <h3 class="af-conv-group-label">{GROUP_LABELS[group]}</h3>
                    <ul class="af-conv-card-list">
                      <For each={items()}>
                        {(item) => (
                          <li>
                            <button
                              type="button"
                              classList={{
                                "af-conv-card": true,
                                "af-conv-card--selected": props.selectedUuid === item.uuid,
                              }}
                              onClick={() => props.onSelect(item.uuid)}
                            >
                              <div class="af-conv-card-header">
                                <span class="af-conv-card-title">
                                  {truncate(item.title || "Untitled", 60)}
                                </span>
                              </div>
                              <div class="af-conv-card-meta">
                                <span class="af-conv-card-project">
                                  {truncate(item.project, 30)}
                                </span>
                                <span class="af-conv-card-stat">
                                  <Clock size={12} />
                                  {relativeTime(item.lastTimestamp)}
                                </span>
                                <span class="af-conv-card-stat">
                                  <MessageCircle size={12} />
                                  {item.messageCount}
                                </span>
                              </div>
                              <Show when={[...item.tags, ...item.customTags].length > 0}>
                                <div class="af-conv-card-tags">
                                  <For each={[...item.tags, ...item.customTags].slice(0, 3)}>
                                    {(tag) => (
                                      <span class="af-conv-card-tag">{tag}</span>
                                    )}
                                  </For>
                                  <Show when={[...item.tags, ...item.customTags].length > 3}>
                                    <span class="af-conv-card-tag af-conv-card-tag--more">
                                      +{[...item.tags, ...item.customTags].length - 3}
                                    </span>
                                  </Show>
                                </div>
                              </Show>
                            </button>
                          </li>
                        )}
                      </For>
                    </ul>
                  </div>
                </Show>
              );
            }}
          </For>

          {/* Empty state */}
          <Show when={storeState().filteredItems.length === 0}>
            <div class="af-empty-panel">
              <MessageCircle size={26} />
              <h3>{STR.noResults}</h3>
            </div>
          </Show>
        </div>
      </Show>
    </section>
  );
}
