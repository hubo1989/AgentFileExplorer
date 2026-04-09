import { createStore } from "zustand/vanilla";
import { homeDir, join } from "@tauri-apps/api/path";
import { exists, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import type {
  ConversationItem,
  ConversationFilter,
  ConversationSort,
  ConversationDateRange,
  ConversationTagData,
} from "../types";
import { DEFAULT_CONVERSATION_TAG_DATA } from "../types";
import { parseAllConversations } from "./parser";
import { tagAllConversations } from "./tagger";

async function getTagFilePath(): Promise<string> {
  return join(await homeDir(), ".claude", "agentfiles-conversations.json");
}

function computeFilteredItems(
  items: ConversationItem[],
  filter: ConversationFilter,
  sort: ConversationSort,
  dateRange: ConversationDateRange,
  activeTags: string[],
  searchQuery: string,
): ConversationItem[] {
  let result = items;

  switch (filter.kind) {
    case "conversation-project":
      result = result.filter((c) => c.project === filter.project);
      break;
    case "conversation-tag":
      result = result.filter(
        (c) => c.tags.includes(filter.tag) || c.customTags.includes(filter.tag),
      );
      break;
    case "conversation-favorites":
      result = result.filter((c) => c.isFavorite);
      break;
  }

  if (dateRange !== "all") {
    const now = Date.now();
    const days = { today: 1, "7d": 7, "30d": 30, "90d": 90, "180d": 180 }[dateRange];
    const cutoff = now - days * 86400000;
    result = result.filter((c) => new Date(c.lastTimestamp).getTime() >= cutoff);
  }

  if (activeTags.length > 0) {
    result = result.filter((c) => {
      const allTags = [...c.tags, ...c.customTags];
      return activeTags.every((t) => allTags.includes(t));
    });
  }

  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    result = result.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.project.toLowerCase().includes(q) ||
        c.tags.some((t) => t.includes(q)) ||
        c.customTags.some((t) => t.includes(q)) ||
        c.messages.some((m) => m.text.toLowerCase().includes(q)),
    );
  }

  if (sort === "messages") {
    result = [...result].sort((a, b) => b.messageCount - a.messageCount);
  }

  return result;
}

export interface ConversationStoreState {
  items: ConversationItem[];
  filteredItems: ConversationItem[];
  filter: ConversationFilter;
  sort: ConversationSort;
  dateRange: ConversationDateRange;
  activeTags: string[];
  searchQuery: string;
  loading: boolean;
  tagData: ConversationTagData;
}

export interface ConversationStoreActions {
  refresh: () => Promise<void>;
  setFilter: (filter: ConversationFilter) => void;
  setSort: (sort: ConversationSort) => void;
  setDateRange: (range: ConversationDateRange) => void;
  toggleTag: (tag: string) => void;
  clearTags: () => void;
  setSearch: (query: string) => void;
  toggleFavorite: (uuid: string) => Promise<void>;
  addCustomTag: (uuid: string, tag: string) => Promise<void>;
  removeCustomTag: (uuid: string, tag: string) => Promise<void>;
  getItem: (uuid: string) => ConversationItem | undefined;
  getProjectCounts: () => Map<string, number>;
  getAllTags: () => Map<string, number>;
}

export type ConversationStore = ReturnType<typeof createConversationStore>;

export function createConversationStore() {
  return createStore<ConversationStoreState & ConversationStoreActions>((set, get) => ({
    items: [],
    filteredItems: [],
    filter: { kind: "all-conversations" },
    sort: "date",
    dateRange: "today",
    activeTags: [],
    searchQuery: "",
    loading: false,
    tagData: { ...DEFAULT_CONVERSATION_TAG_DATA },

    refresh: async () => {
      set({ loading: true });
      try {
        const tagData = await loadTagData();
        const items = await parseAllConversations();
        tagAllConversations(items);
        applyTagData(items, tagData);
        set((state) => ({
          items,
          filteredItems: computeFilteredItems(
            items,
            state.filter,
            state.sort,
            state.dateRange,
            state.activeTags,
            state.searchQuery,
          ),
          tagData,
          loading: false,
        }));
      } catch {
        set({ loading: false });
      }
    },

    setFilter: (filter) => {
      set((state) => ({
        filter,
        filteredItems: computeFilteredItems(
          state.items, filter, state.sort, state.dateRange, state.activeTags, state.searchQuery,
        ),
      }));
    },

    setSort: (sort) => {
      set((state) => ({
        sort,
        filteredItems: computeFilteredItems(
          state.items, state.filter, sort, state.dateRange, state.activeTags, state.searchQuery,
        ),
      }));
    },

    setDateRange: (range) => {
      set((state) => ({
        dateRange: range,
        filteredItems: computeFilteredItems(
          state.items, state.filter, state.sort, range, state.activeTags, state.searchQuery,
        ),
      }));
    },

    toggleTag: (tag) => {
      set((state) => {
        const activeTags = state.activeTags.includes(tag)
          ? state.activeTags.filter((t) => t !== tag)
          : [...state.activeTags, tag];
        return {
          activeTags,
          filteredItems: computeFilteredItems(
            state.items, state.filter, state.sort, state.dateRange, activeTags, state.searchQuery,
          ),
        };
      });
    },

    clearTags: () => {
      set((state) => ({
        activeTags: [],
        filteredItems: computeFilteredItems(
          state.items, state.filter, state.sort, state.dateRange, [], state.searchQuery,
        ),
      }));
    },

    setSearch: (query) => {
      set((state) => ({
        searchQuery: query,
        filteredItems: computeFilteredItems(
          state.items, state.filter, state.sort, state.dateRange, state.activeTags, query,
        ),
      }));
    },

    toggleFavorite: async (uuid) => {
      const { tagData, items } = get();
      const idx = tagData.favorites.indexOf(uuid);
      if (idx >= 0) {
        tagData.favorites.splice(idx, 1);
      } else {
        tagData.favorites.push(uuid);
      }
      await saveTagData(tagData);

      const item = items.find((c) => c.uuid === uuid);
      if (item) item.isFavorite = !item.isFavorite;

      set((state) => ({
        tagData: { ...tagData },
        filteredItems: computeFilteredItems(
          state.items, state.filter, state.sort, state.dateRange, state.activeTags, state.searchQuery,
        ),
      }));
    },

    addCustomTag: async (uuid, tag) => {
      const { tagData, items } = get();
      if (!tagData.customTags[uuid]) {
        tagData.customTags[uuid] = [];
      }
      if (!tagData.customTags[uuid].includes(tag)) {
        tagData.customTags[uuid].push(tag);
      }
      await saveTagData(tagData);

      const item = items.find((c) => c.uuid === uuid);
      if (item && !item.customTags.includes(tag)) {
        item.customTags.push(tag);
      }

      set((state) => ({
        tagData: { ...tagData },
        filteredItems: computeFilteredItems(
          state.items, state.filter, state.sort, state.dateRange, state.activeTags, state.searchQuery,
        ),
      }));
    },

    removeCustomTag: async (uuid, tag) => {
      const { tagData, items } = get();
      if (tagData.customTags[uuid]) {
        tagData.customTags[uuid] = tagData.customTags[uuid].filter((t) => t !== tag);
      }
      await saveTagData(tagData);

      const item = items.find((c) => c.uuid === uuid);
      if (item) {
        item.customTags = item.customTags.filter((t) => t !== tag);
      }

      set((state) => ({
        tagData: { ...tagData },
        filteredItems: computeFilteredItems(
          state.items, state.filter, state.sort, state.dateRange, state.activeTags, state.searchQuery,
        ),
      }));
    },

    getItem: (uuid) => get().items.find((c) => c.uuid === uuid),

    getProjectCounts: () => {
      const counts = new Map<string, number>();
      for (const item of get().items) {
        counts.set(item.project, (counts.get(item.project) || 0) + 1);
      }
      return counts;
    },

    getAllTags: () => {
      const counts = new Map<string, number>();
      for (const item of get().items) {
        for (const tag of [...item.tags, ...item.customTags]) {
          counts.set(tag, (counts.get(tag) || 0) + 1);
        }
      }
      return counts;
    },
  }));
}

async function loadTagData(): Promise<ConversationTagData> {
  try {
    const tagFile = await getTagFilePath();
    if (await exists(tagFile)) {
      const raw = await readTextFile(tagFile);
      return JSON.parse(raw) as ConversationTagData;
    }
  } catch { /* ignore */ }
  return { ...DEFAULT_CONVERSATION_TAG_DATA };
}

async function saveTagData(tagData: ConversationTagData): Promise<void> {
  try {
    const tagFile = await getTagFilePath();
    await writeTextFile(tagFile, JSON.stringify(tagData, null, 2));
  } catch { /* silent */ }
}

function applyTagData(items: ConversationItem[], tagData: ConversationTagData): void {
  for (const item of items) {
    item.customTags = tagData.customTags[item.uuid] || [];
    item.isFavorite = tagData.favorites.includes(item.uuid);
  }
}
