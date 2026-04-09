import { describe, expect, it, vi } from "vitest";
import {
  extractImportableSettings,
  findObsidianMigrationCandidates,
  importObsidianSettings,
} from "../../src/lib/obsidianMigration";
import { DEFAULT_MIGRATION_STATE } from "../../src/lib/settings";
import { DEFAULT_SETTINGS } from "../../src/lib/types";

describe("obsidianMigration", () => {
  it("extracts only supported settings fields from legacy data", () => {
    const imported = extractImportableSettings({
      favorites: ["alpha", "beta"],
      collections: {
        Core: ["alpha"],
      },
      tools: {
        codex: {
          enabled: false,
          customPaths: ["/tmp/codex"],
        },
      },
      watchEnabled: false,
      watchDebounceMs: 750,
      packageRunner: "bunx",
      projectScanEnabled: false,
      projectsHomeDir: "/Users/hubo/Projects",
      customScanPaths: ["/Users/hubo/Projects/AgentVault"],
      ignored: "value",
    });

    expect(imported).toEqual({
      favorites: ["alpha", "beta"],
      collections: {
        Core: ["alpha"],
      },
      tools: {
        codex: {
          enabled: false,
          customPaths: ["/tmp/codex"],
        },
      },
      watchEnabled: false,
      watchDebounceMs: 750,
      packageRunner: "bunx",
      projectScanEnabled: false,
      projectsHomeDir: "/Users/hubo/Projects",
      customScanPaths: ["/Users/hubo/Projects/AgentVault"],
    });
  });

  it("discovers migration candidates from common roots and nested vault folders", async () => {
    const listDirectories = vi.fn(async (path: string) => {
      if (path === "/Users/hubo/Documents") {
        return ["/Users/hubo/Documents/AgentVault"];
      }
      if (path === "/Users/hubo/Projects") {
        return [
          "/Users/hubo/Projects/Work",
          "/Users/hubo/Projects/Work/ProjectVault",
        ];
      }
      return [];
    });
    const existsPath = vi.fn(async (path: string) =>
      [
        "/Users/hubo/Documents/AgentVault/.obsidian/plugins/agentfiles/data.json",
        "/Users/hubo/Projects/Work/ProjectVault/.obsidian/plugins/agentfiles/data.json",
      ].includes(path),
    );

    const candidates = await findObsidianMigrationCandidates(
      {
        roots: ["/Users/hubo/Documents", "/Users/hubo/Projects"],
        maxDepth: 2,
      },
      {
        joinPath: async (...parts) => parts.join("/").replace(/\/+/g, "/"),
        listDirectories,
        existsPath,
      },
    );

    expect(candidates).toEqual([
      {
        vaultPath: "/Users/hubo/Documents/AgentVault",
        dataPath: "/Users/hubo/Documents/AgentVault/.obsidian/plugins/agentfiles/data.json",
      },
      {
        vaultPath: "/Users/hubo/Projects/Work/ProjectVault",
        dataPath: "/Users/hubo/Projects/Work/ProjectVault/.obsidian/plugins/agentfiles/data.json",
      },
    ]);
  });

  it("imports legacy settings into the desktop store and records migration metadata", async () => {
    const store = {
      get: vi.fn(async () => undefined),
      set: vi.fn(async () => undefined),
      save: vi.fn(async () => undefined),
    };

    const result = await importObsidianSettings(
      {
        vaultPath: "/Users/hubo/Documents/AgentVault",
        currentSettings: {
          ...DEFAULT_SETTINGS,
          packageRunner: "npx",
        },
        now: () => "2026-04-02T12:00:00.000Z",
      },
      {
        store,
        joinPath: async (...parts) => parts.join("/").replace(/\/+/g, "/"),
        readText: async () =>
          JSON.stringify({
            favorites: ["alpha"],
            collections: {
              Imported: ["alpha"],
            },
            packageRunner: "bunx",
            watchEnabled: false,
          }),
      },
    );

    expect(result.settings).toMatchObject({
      favorites: ["alpha"],
      collections: {
        Imported: ["alpha"],
      },
      packageRunner: "bunx",
      watchEnabled: false,
    });
    expect(result.migration).toEqual({
      ...DEFAULT_MIGRATION_STATE,
      obsidianImportCompleted: true,
      importedAt: "2026-04-02T12:00:00.000Z",
      sourceVaultPath: "/Users/hubo/Documents/AgentVault",
    });
    expect(store.set).toHaveBeenCalledWith("settings", result.settings);
    expect(store.set).toHaveBeenCalledWith("migration", result.migration);
  });
});
