import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MIGRATION_STATE,
  loadMigrationState,
  loadSettings,
  saveMigrationState,
  saveSettings,
} from "../../src/lib/settings";
import { DEFAULT_SETTINGS } from "../../src/lib/types";

describe("settings", () => {
  it("loads settings with defaults merged in", async () => {
    const store = {
      get: vi.fn(async () => ({
        watchEnabled: false,
        tools: {
          codex: {
            enabled: false,
            customPaths: ["/tmp/custom"],
          },
        },
      })),
      set: vi.fn(),
      save: vi.fn(),
    };

    const settings = await loadSettings({ store });

    expect(settings.watchEnabled).toBe(false);
    expect(settings.watchDebounceMs).toBe(DEFAULT_SETTINGS.watchDebounceMs);
    expect(settings.tools.codex).toEqual({
      enabled: false,
      customPaths: ["/tmp/custom"],
    });
  });

  it("saves a normalized settings payload", async () => {
    const store = {
      get: vi.fn(),
      set: vi.fn(async () => undefined),
      save: vi.fn(async () => undefined),
    };

    const result = await saveSettings(
      {
        ...DEFAULT_SETTINGS,
        projectScanEnabled: false,
      },
      { store },
    );

    expect(store.set).toHaveBeenCalledWith("settings", result);
    expect(store.save).toHaveBeenCalled();
    expect(result.projectScanEnabled).toBe(false);
  });

  it("loads and saves migration state alongside settings", async () => {
    const store = {
      get: vi.fn(async (key: string) =>
        key === "migration"
          ? {
              obsidianImportCompleted: true,
              sourceVaultPath: "/Users/hubo/Documents/AgentVault",
            }
          : undefined,
      ),
      set: vi.fn(async () => undefined),
      save: vi.fn(async () => undefined),
    };

    const loaded = await loadMigrationState({ store });
    const saved = await saveMigrationState(
      {
        ...DEFAULT_MIGRATION_STATE,
        obsidianImportCompleted: true,
        importedAt: "2026-04-02T09:00:00.000Z",
        sourceVaultPath: "/Users/hubo/Documents/AgentVault",
      },
      { store },
    );

    expect(loaded).toEqual({
      ...DEFAULT_MIGRATION_STATE,
      obsidianImportCompleted: true,
      sourceVaultPath: "/Users/hubo/Documents/AgentVault",
    });
    expect(store.set).toHaveBeenCalledWith("migration", saved);
    expect(saved.obsidianImportCompleted).toBe(true);
    expect(saved.sourceVaultPath).toBe("/Users/hubo/Documents/AgentVault");
  });
});
