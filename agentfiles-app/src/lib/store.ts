import { createStore } from "zustand/vanilla";
import {
  computeFilteredItems,
  countItemsByProject,
  countItemsByTool,
  countItemsByType,
  enrichItemsWithSkillkit,
  type SkillkitEnrichmentSnapshot,
  toggleFavoriteState,
} from "./core/storeSemantics";
import { scanAll as scanAllSkills } from "./scanner";
import {
  getSkillConflicts as loadSkillConflicts,
  getSkillWarnings as loadSkillWarnings,
  getSkillkitStatsWithDaily as loadSkillkitStatsWithDaily,
  isSkillkitAvailable as detectSkillkitAvailability,
  type SkillkitStatsWithDaily,
} from "./skillkit";
import {
  DEFAULT_SETTINGS,
  type ChopsSettings,
  type SidebarFilter,
  type SkillItem,
  type SkillSortMode,
} from "./types";

type ScanAllFn = (settings: ChopsSettings) => Promise<Map<string, SkillItem>>;

export interface SkillStoreState {
  items: Map<string, SkillItem>;
  allItems: SkillItem[];
  filteredItems: SkillItem[];
  activeFilter: SidebarFilter;
  searchQuery: string;
  sortMode: SkillSortMode;
  projectsHomeDir: string;
  settings: ChopsSettings;
  hasSkillkit: boolean;
  isLoading: boolean;
  errorMessage: string | null;
}

export interface SkillStoreActions {
  refresh: (settings: ChopsSettings) => Promise<void>;
  setFilter: (filter: SidebarFilter) => void;
  setSearch: (query: string) => void;
  setSort: (mode: SkillSortMode) => void;
  toggleFavorite: (id: string) => void;
  getToolCounts: () => Map<string, number>;
  getTypeCounts: () => Map<string, number>;
  getProjectCounts: () => Map<string, number>;
}

export type SkillStore = ReturnType<typeof createSkillStore>;

interface SkillStoreOptions {
  scanAll?: ScanAllFn;
  isSkillkitAvailable?: () => Promise<boolean>;
  getSkillkitStatsWithDaily?: () => Promise<Map<string, SkillkitStatsWithDaily>>;
  getSkillConflicts?: () => Promise<
    Map<string, Array<{ skillName: string; similarity: number }>>
  >;
  getSkillWarnings?: () => Promise<{
    oversized: Array<{ name: string; lines: number }>;
    longDesc: Array<{ name: string; chars: number }>;
  }>;
}

function getVisibleItems(state: SkillStoreState): SkillItem[] {
  return computeFilteredItems(
    state.allItems,
    state.activeFilter,
    state.searchQuery,
    state.projectsHomeDir,
    state.sortMode,
  );
}

async function loadSkillkitSnapshot(
  options: SkillStoreOptions,
): Promise<{ hasSkillkit: boolean; snapshot: SkillkitEnrichmentSnapshot | null }> {
  const isSkillkitAvailable =
    options.isSkillkitAvailable ?? detectSkillkitAvailability;

  try {
    const hasSkillkit = await isSkillkitAvailable();
    if (!hasSkillkit) {
      return { hasSkillkit: false, snapshot: null };
    }

    try {
      const getSkillkitStatsWithDaily =
        options.getSkillkitStatsWithDaily ?? loadSkillkitStatsWithDaily;
      const getSkillConflicts = options.getSkillConflicts ?? loadSkillConflicts;
      const getSkillWarnings = options.getSkillWarnings ?? loadSkillWarnings;
      const [stats, conflicts, warnings] = await Promise.all([
        getSkillkitStatsWithDaily(),
        getSkillConflicts(),
        getSkillWarnings(),
      ]);

      return {
        hasSkillkit: true,
        snapshot: {
          stats,
          conflicts,
          warnings,
        },
      };
    } catch {
      return { hasSkillkit: true, snapshot: null };
    }
  } catch {
    return { hasSkillkit: false, snapshot: null };
  }
}

export function createSkillStore(options: SkillStoreOptions = {}) {
  const scanAll = options.scanAll ?? scanAllSkills;

  return createStore<SkillStoreState & SkillStoreActions>((set, get) => ({
    items: new Map(),
    allItems: [],
    filteredItems: [],
    activeFilter: { kind: "all" },
    searchQuery: "",
    sortMode: "name",
    projectsHomeDir: "",
    settings: structuredClone(DEFAULT_SETTINGS),
    hasSkillkit: false,
    isLoading: false,
    errorMessage: null,
    refresh: async (settings) => {
      const nextSettings = structuredClone(settings);
      set({
        isLoading: true,
        errorMessage: null,
        settings: nextSettings,
        projectsHomeDir: nextSettings.projectsHomeDir,
      });

      try {
        const [items, skillkit] = await Promise.all([
          scanAll(nextSettings),
          loadSkillkitSnapshot(options),
        ]);
        const enrichedItems = skillkit.snapshot
          ? enrichItemsWithSkillkit(items, skillkit.snapshot)
          : items;
        const allItems = Array.from(enrichedItems.values());
        set((state) => ({
          items: enrichedItems,
          allItems,
          filteredItems: computeFilteredItems(
            allItems,
            state.activeFilter,
            state.searchQuery,
            nextSettings.projectsHomeDir,
            state.sortMode,
          ),
          hasSkillkit: skillkit.hasSkillkit,
          isLoading: false,
          errorMessage: null,
          settings: nextSettings,
          projectsHomeDir: nextSettings.projectsHomeDir,
        }));
      } catch (error) {
        set({
          isLoading: false,
          errorMessage: String(error),
        });
      }
    },
    setFilter: (filter) => {
      set((state) => {
        const nextState = {
          ...state,
          activeFilter: filter,
        };
        return {
          activeFilter: filter,
          filteredItems: getVisibleItems(nextState),
        };
      });
    },
    setSearch: (query) => {
      set((state) => {
        const nextState = {
          ...state,
          searchQuery: query,
        };
        return {
          searchQuery: query,
          filteredItems: getVisibleItems(nextState),
        };
      });
    },
    setSort: (mode) => {
      set((state) => {
        const nextState = {
          ...state,
          sortMode: mode,
        };
        return {
          sortMode: mode,
          filteredItems: getVisibleItems(nextState),
        };
      });
    },
    toggleFavorite: (id) => {
      const state = get();
      const item = state.items.get(id);
      if (!item) {
        return;
      }

      const next = toggleFavoriteState(item, state.settings);
      const items = new Map(state.items);
      items.set(id, next.item);
      const allItems = Array.from(items.values());

      set({
        items,
        allItems,
        filteredItems: computeFilteredItems(
          allItems,
          state.activeFilter,
          state.searchQuery,
          state.projectsHomeDir,
        ),
        settings: next.settings,
      });
    },
    getToolCounts: () => countItemsByTool(get().allItems),
    getTypeCounts: () => countItemsByType(get().allItems),
    getProjectCounts: () =>
      countItemsByProject(get().allItems, get().projectsHomeDir),
  }));
}
