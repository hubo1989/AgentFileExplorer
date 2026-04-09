import { fireEvent, render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SettingsView } from "../../src/components/views/Settings";
import { DEFAULT_MIGRATION_STATE } from "../../src/lib/settings";
import { DEFAULT_SETTINGS, type ToolConfig } from "../../src/lib/types";
import type { AppUpdateState } from "../../src/lib/updater";

const TOOL_CONFIGS: ToolConfig[] = [
  {
    id: "codex",
    name: "Codex",
    color: "#000000",
    icon: "cpu",
    paths: [],
    agentPaths: [],
    isInstalled: () => true,
  },
];

describe("SettingsView", () => {
  it("shows migration candidates and forwards import actions", async () => {
    const onImportFromVault = vi.fn(async () => undefined);
    const onPickVaultForMigration = vi.fn(async () => undefined);
    const onDismissMigration = vi.fn(async () => undefined);

    const { getByRole, getByText } = render(() => (
      <SettingsView
        settings={DEFAULT_SETTINGS}
        toolConfigs={TOOL_CONFIGS}
        migrationState={DEFAULT_MIGRATION_STATE}
        migrationCandidates={[
          {
            vaultPath: "/Users/hubo/Documents/AgentVault",
            dataPath:
              "/Users/hubo/Documents/AgentVault/.obsidian/plugins/agentfiles/data.json",
          },
        ]}
        onDismissMigration={onDismissMigration}
        onImportFromVault={onImportFromVault}
        onPickVaultForMigration={onPickVaultForMigration}
        onSave={vi.fn()}
      />
    ));

    expect(getByText("Obsidian import")).toBeInTheDocument();
    expect(getByText("/Users/hubo/Documents/AgentVault")).toBeInTheDocument();

    await fireEvent.click(getByRole("button", { name: "Import detected vault" }));
    expect(onImportFromVault).toHaveBeenCalledWith("/Users/hubo/Documents/AgentVault");

    await fireEvent.click(getByRole("button", { name: "Choose vault folder" }));
    expect(onPickVaultForMigration).toHaveBeenCalled();

    await fireEvent.click(getByRole("button", { name: "Dismiss" }));
    expect(onDismissMigration).toHaveBeenCalled();
  });

  it("shows the completed import state when migration already ran", () => {
    const { getByText, queryByRole } = render(() => (
      <SettingsView
        settings={DEFAULT_SETTINGS}
        toolConfigs={TOOL_CONFIGS}
        migrationState={{
          ...DEFAULT_MIGRATION_STATE,
          obsidianImportCompleted: true,
          importedAt: "2026-04-02T12:00:00.000Z",
          sourceVaultPath: "/Users/hubo/Documents/AgentVault",
        }}
        migrationCandidates={[]}
        onSave={vi.fn()}
      />
    ));

    expect(getByText("Imported from /Users/hubo/Documents/AgentVault")).toBeInTheDocument();
    expect(queryByRole("button", { name: "Dismiss" })).not.toBeInTheDocument();
  });

  it("renders updater actions and forwards check/install callbacks", async () => {
    const onCheckForUpdates = vi.fn(async () => undefined);
    const onInstallUpdate = vi.fn(async () => undefined);
    const updateState: AppUpdateState = {
      kind: "available",
      version: "0.2.0",
      currentVersion: "0.1.0",
      notes: "Ship desktop updater.",
      publishedAt: "2026-04-02T10:00:00.000Z",
      update: {
        version: "0.2.0",
        currentVersion: "0.1.0",
        downloadAndInstall: vi.fn(async () => undefined),
      },
    };

    const { getByRole, getByText } = render(() => (
      <SettingsView
        settings={DEFAULT_SETTINGS}
        toolConfigs={TOOL_CONFIGS}
        migrationState={DEFAULT_MIGRATION_STATE}
        migrationCandidates={[]}
        updateState={updateState}
        onCheckForUpdates={onCheckForUpdates}
        onInstallUpdate={onInstallUpdate}
        onSave={vi.fn()}
      />
    ));

    expect(getByText("App updates")).toBeInTheDocument();
    expect(getByText("Version 0.2.0 is ready to install.")).toBeInTheDocument();
    expect(getByText("Ship desktop updater.")).toBeInTheDocument();

    await fireEvent.click(getByRole("button", { name: "Check for updates" }));
    expect(onCheckForUpdates).toHaveBeenCalled();

    await fireEvent.click(getByRole("button", { name: "Install update" }));
    expect(onInstallUpdate).toHaveBeenCalled();
  });
});
