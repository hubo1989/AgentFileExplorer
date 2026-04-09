import { isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { createEffect, createMemo, createSignal, onCleanup, onMount, Show } from "solid-js";
import { SkillDetail } from "./components/layout/SkillDetail";
import { Sidebar } from "./components/layout/Sidebar";
import { AppErrorBoundary } from "./components/ui/AppErrorBoundary";
import { SkillList } from "./components/layout/SkillList";
import { ToastRegion, type ToastMessage } from "./components/ui/Toast";
import { DashboardView } from "./components/views/Dashboard";
import { MarketplaceView } from "./components/views/Marketplace";
import { SettingsView } from "./components/views/Settings";
import { ConversationList } from "./components/views/ConversationList";
import { ConversationDetail } from "./components/views/ConversationDetail";
import { pruneItemFromSettings, resolveDeletionTarget } from "./lib/catalogActions";
import { updateAllSkills } from "./lib/marketplace";
import {
  findObsidianMigrationCandidates,
  importObsidianSettings,
  type ObsidianMigrationCandidate,
} from "./lib/obsidianMigration";
import { getWatchPaths } from "./lib/scanner";
import {
  DEFAULT_MIGRATION_STATE,
  loadMigrationState,
  saveMigrationState,
  loadSettings,
  saveSettings,
  type MigrationState,
} from "./lib/settings";
import { initializeAppLogging } from "./lib/logger";
import { runSkillkitAction } from "./lib/skillkit";
import { UI_STRINGS } from "./lib/strings";
import { createSkillStore } from "./lib/store";
import { createConversationStore } from "./lib/conversations/store";
import { getToolConfigs } from "./lib/tool-configs";
import type { AppView, ChopsSettings, SkillItem, ToolConfig } from "./lib/types";
import { DEFAULT_SETTINGS } from "./lib/types";
import {
  checkForAppUpdate,
  createUpdaterRuntimeConfig,
  installAppUpdate,
  type AppUpdateState,
} from "./lib/updater";
import { SkillWatcher } from "./lib/watcher";
import { deletePath } from "./lib/runtime";
import "./App.css";

const skillStore = createSkillStore();
const conversationStore = createConversationStore();
let toastCounter = 0;
const updaterConfig = createUpdaterRuntimeConfig();

function summarizeByType(items: SkillItem[]): Array<{ label: string; count: number }> {
  const counts = new Map<string, number>();
  for (const item of items) {
    counts.set(item.type, (counts.get(item.type) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((left, right) => right.count - left.count);
}

function summarizeByTool(items: SkillItem[]): Array<{ label: string; count: number }> {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const tool of item.tools) {
      counts.set(tool, (counts.get(tool) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((left, right) => right.count - left.count);
}

function App() {
  const tauriAvailable = isTauri();
  const [toolConfigs, setToolConfigs] = createSignal<ToolConfig[]>([]);
  const [errorMessage, setErrorMessage] = createSignal<string | null>(null);
  const [activeView, setActiveView] = createSignal<AppView>("browse");
  const [migrationBusy, setMigrationBusy] = createSignal(false);
  const [migrationCandidates, setMigrationCandidates] = createSignal<
    ObsidianMigrationCandidate[]
  >([]);
  const [migrationState, setMigrationState] = createSignal<MigrationState>(
    DEFAULT_MIGRATION_STATE,
  );
  const [updateState, setUpdateState] = createSignal<AppUpdateState>({ kind: "idle" });
  const [settingsLoaded, setSettingsLoaded] = createSignal(DEFAULT_SETTINGS);
  const [storeState, setStoreState] = createSignal(skillStore.getState());
  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const [refreshPending, setRefreshPending] = createSignal(false);
  const [toasts, setToasts] = createSignal<ToastMessage[]>([]);
  const [convStoreState, setConvStoreState] = createSignal(conversationStore.getState());
  const [selectedConvUuid, setSelectedConvUuid] = createSignal<string | null>(null);
  let watcher: SkillWatcher | null = null;

  function pushToast(toast: Omit<ToastMessage, "id">): void {
    const id = `toast-${toastCounter += 1}`;
    setToasts((currentToasts) => [...currentToasts, { ...toast, id }]);
  }

  function dismissToast(id: string): void {
    setToasts((currentToasts) => currentToasts.filter((toast) => toast.id !== id));
  }

  async function restartWatcher(nextSettings: ChopsSettings): Promise<void> {
    watcher?.close();
    watcher = null;

    if (!tauriAvailable || !nextSettings.watchEnabled) {
      return;
    }

    watcher = new SkillWatcher(nextSettings.watchDebounceMs, () => {
      void refreshScan(false, true);
    });
    await watcher.watchPaths(await getWatchPaths(nextSettings));
  }

  async function refreshScan(showToast = true, silent = false): Promise<void> {
    setRefreshPending(true);
    const nextSettings = settingsLoaded();

    await skillStore.getState().refresh(nextSettings);
    const nextState = skillStore.getState();
    setStoreState(nextState);
    setRefreshPending(false);

    if (nextState.errorMessage) {
      setErrorMessage(nextState.errorMessage);
      if (!silent) {
        pushToast({
          tone: "error",
          title: UI_STRINGS.toasts.refreshError,
          description: nextState.errorMessage,
        });
      }
      return;
    }

    setErrorMessage(null);
    if (showToast) {
      pushToast({
        tone: "success",
        title: "Scan refreshed",
        description: UI_STRINGS.toasts.refreshSuccess(nextState.allItems.length),
      });
    }
  }

  async function refreshMigrationCandidates(
    nextMigrationState: MigrationState,
  ): Promise<void> {
    if (!tauriAvailable || nextMigrationState.obsidianImportCompleted) {
      setMigrationCandidates([]);
      return;
    }

    const candidates = await findObsidianMigrationCandidates();
    setMigrationCandidates(candidates);

    if (!nextMigrationState.dismissedAt && candidates.length > 0) {
      setActiveView((currentView) => (currentView === "browse" ? "settings" : currentView));
    }
  }

  async function persistSettings(nextSettings: ChopsSettings): Promise<void> {
    const savedSettings = await saveSettings(nextSettings);
    setSettingsLoaded(savedSettings);
    await refreshScan(false, true);
    await restartWatcher(savedSettings);
    pushToast({
      tone: "success",
      title: "Settings updated",
      description: UI_STRINGS.toasts.settingsSaved,
    });
  }

  async function handleImportFromVault(vaultPath: string): Promise<void> {
    setMigrationBusy(true);

    try {
      const result = await importObsidianSettings({
        vaultPath,
        currentSettings: settingsLoaded(),
      });

      setSettingsLoaded(result.settings);
      setMigrationState(result.migration);
      setMigrationCandidates([]);
      await refreshScan(false, true);
      await restartWatcher(result.settings);
      setActiveView("browse");
      pushToast({
        tone: "success",
        title: UI_STRINGS.settings.migrationTitle,
        description: UI_STRINGS.toasts.migrationSuccess(vaultPath),
      });
    } catch (error) {
      pushToast({
        tone: "error",
        title: UI_STRINGS.settings.migrationTitle,
        description: String(error) || UI_STRINGS.toasts.migrationError,
      });
    } finally {
      setMigrationBusy(false);
    }
  }

  async function handlePickVaultForMigration(): Promise<void> {
    const selection = await open({
      directory: true,
      multiple: false,
      title: UI_STRINGS.settings.migrationChooseAction,
    });

    if (typeof selection !== "string" || selection.length === 0) {
      return;
    }

    await handleImportFromVault(selection);
  }

  async function handleDismissMigration(): Promise<void> {
    const nextMigrationState = await saveMigrationState({
      ...migrationState(),
      dismissedAt: new Date().toISOString(),
    });
    setMigrationState(nextMigrationState);
  }

  async function handleCheckForUpdates(): Promise<void> {
    setUpdateState({ kind: "checking" });
    const nextState = await checkForAppUpdate(updaterConfig);
    setUpdateState(nextState);

    if (nextState.kind === "available") {
      pushToast({
        tone: "info",
        title: UI_STRINGS.settings.updaterTitle,
        description: UI_STRINGS.toasts.updateAvailable(nextState.version),
      });
      return;
    }

    if (nextState.kind === "error") {
      pushToast({
        tone: "error",
        title: UI_STRINGS.settings.updaterTitle,
        description: nextState.message || UI_STRINGS.toasts.updateCheckError,
      });
    }
  }

  async function handleInstallUpdate(): Promise<void> {
    const currentState = updateState();
    if (currentState.kind !== "available") {
      return;
    }

    setUpdateState({
      kind: "installing",
      version: currentState.version,
    });

    const nextState = await installAppUpdate(updaterConfig, currentState.update);
    setUpdateState(nextState);

    if (nextState.kind === "installed") {
      pushToast({
        tone: "success",
        title: UI_STRINGS.settings.updaterTitle,
        description: UI_STRINGS.toasts.updateInstalled(nextState.version),
      });
      return;
    }

    if (nextState.kind === "error") {
      pushToast({
        tone: "error",
        title: UI_STRINGS.settings.updaterTitle,
        description: nextState.message || UI_STRINGS.toasts.updateCheckError,
      });
    }
  }

  onMount(() => {
    const unsubscribe = skillStore.subscribe((state) => {
      setStoreState(state);
    });
    const unsubscribeConv = conversationStore.subscribe((state) => {
      setConvStoreState(state);
    });

    if (tauriAvailable) {
      void (async () => {
        try {
          await initializeAppLogging();
          const [loadedSettings, loadedToolConfigs, loadedMigrationState] = await Promise.all([
            loadSettings(),
            getToolConfigs(),
            loadMigrationState(),
          ]);
          setSettingsLoaded(loadedSettings);
          setToolConfigs(loadedToolConfigs);
          setMigrationState(loadedMigrationState);
          await refreshScan(false, true);
          await restartWatcher(loadedSettings);
          await refreshMigrationCandidates(loadedMigrationState);
        } catch (error) {
          setErrorMessage(String(error));
        }
      })();
    }

    onCleanup(unsubscribe);
    onCleanup(unsubscribeConv);
    onCleanup(() => watcher?.close());
  });

  async function handleToggleFavorite(item: SkillItem): Promise<void> {
    skillStore.getState().toggleFavorite(item.id);
    const nextSettings = skillStore.getState().settings;
    setSettingsLoaded(nextSettings);
    await saveSettings(nextSettings);
  }

  async function handleSaveContent(item: SkillItem, content: string): Promise<void> {
    try {
      await writeTextFile(item.filePath, content);
      pushToast({
        tone: "success",
        title: item.name,
        description: UI_STRINGS.toasts.saveSuccess(item.name),
      });
      await refreshScan(false, true);
      setSelectedId(item.id);
    } catch (error) {
      pushToast({
        tone: "error",
        title: UI_STRINGS.toasts.saveError,
        description: String(error),
      });
    }
  }

  async function handleDeleteItem(item: SkillItem): Promise<void> {
    const target = resolveDeletionTarget(item);
    if (!target) {
      pushToast({
        tone: "error",
        title: item.name,
        description: UI_STRINGS.toasts.deleteBlocked,
      });
      return;
    }

    try {
      await deletePath(target.path);
      const nextSettings = pruneItemFromSettings(item.id, settingsLoaded());
      await saveSettings(nextSettings);
      setSettingsLoaded(nextSettings);
      setSelectedId(null);
      pushToast({
        tone: "success",
        title: item.name,
        description: UI_STRINGS.toasts.removeSuccess(item.name),
      });
      await refreshScan(false, true);
    } catch (error) {
      pushToast({
        tone: "error",
        title: item.name,
        description: String(error) || UI_STRINGS.toasts.removeError(item.name),
      });
    }
  }

  async function handleUpdateSkills(): Promise<void> {
    const result = await updateAllSkills(settingsLoaded().packageRunner);
    if (result.success) {
      pushToast({
        tone: "success",
        title: UI_STRINGS.dashboard.updateSkills,
        description: UI_STRINGS.toasts.updateSkillsSuccess(result.count),
      });
      await refreshScan(false, true);
      return;
    }

    pushToast({
      tone: "error",
      title: UI_STRINGS.dashboard.updateSkills,
      description: result.output || UI_STRINGS.toasts.updateSkillsError,
    });
  }

  async function handleScanSessions(): Promise<void> {
    const result = await runSkillkitAction("scan");
    if (result.success) {
      pushToast({
        tone: "success",
        title: UI_STRINGS.dashboard.scanSessions,
        description: UI_STRINGS.toasts.scanSessionsSuccess,
      });
      await refreshScan(false, true);
      return;
    }

    pushToast({
      tone: "error",
      title: UI_STRINGS.dashboard.scanSessions,
      description: result.output || UI_STRINGS.toasts.scanSessionsError,
    });
  }

  async function handlePruneStale(): Promise<void> {
    const result = await runSkillkitAction("prune --yes");
    if (result.success) {
      pushToast({
        tone: "success",
        title: UI_STRINGS.dashboard.pruneStale,
        description: UI_STRINGS.toasts.pruneStaleSuccess,
      });
      await refreshScan(false, true);
      return;
    }

    pushToast({
      tone: "error",
      title: UI_STRINGS.dashboard.pruneStale,
      description: result.output || UI_STRINGS.toasts.pruneStaleError,
    });
  }

  createEffect(() => {
    const visibleIds = storeState().filteredItems.map((item) => item.id);
    if (visibleIds.length === 0) {
      if (selectedId() !== null) {
        setSelectedId(null);
      }
      return;
    }

    if (!selectedId() || !visibleIds.includes(selectedId() as string)) {
      setSelectedId(visibleIds[0]);
    }
  });

  createEffect(() => {
    if (activeView() === "conversations" && convStoreState().items.length === 0 && !convStoreState().loading) {
      void conversationStore.getState().refresh();
    }
  });

  const selectedItem = createMemo(
    () => storeState().filteredItems.find((item) => item.id === selectedId()) ?? null,
  );
  const typeSummary = createMemo(() => summarizeByType(storeState().allItems));
  const toolSummary = createMemo(() => summarizeByTool(storeState().allItems));
  const toolCounts = createMemo(() => {
    storeState();
    return skillStore.getState().getToolCounts();
  });
  const typeCounts = createMemo(() => {
    storeState();
    return skillStore.getState().getTypeCounts();
  });
  const projectCounts = createMemo(() => {
    storeState();
    return skillStore.getState().getProjectCounts();
  });
  const shouldShowMigrationPrompt = createMemo(
    () =>
      tauriAvailable &&
      !migrationState().obsidianImportCompleted &&
      !migrationState().dismissedAt,
  );

  return (
    <main class="app-shell">
      <section class="hero">
        <p class="eyebrow">{UI_STRINGS.app.eyebrow}</p>
        <h1>{UI_STRINGS.app.title}</h1>
        <p class="lede">{UI_STRINGS.app.subtitle}</p>
        <div class="hero-actions">
          <button
            type="button"
            onClick={() => void refreshScan()}
            disabled={!tauriAvailable || refreshPending()}
          >
            {refreshPending() ? UI_STRINGS.app.refreshBusy : UI_STRINGS.app.refresh}
          </button>
          <button
            type="button"
            class="secondary-button"
            onClick={() =>
              setActiveView((currentView) =>
                currentView === "settings" ? "browse" : "settings",
              )
            }
          >
            {activeView() === "settings"
              ? UI_STRINGS.app.closeSettings
              : UI_STRINGS.app.settings}
          </button>
          <span class="status-pill">
            {storeState().allItems.length > 0
              ? `${storeState().allItems.length} items loaded`
              : "Waiting for first scan"}
          </span>
        </div>
        <Show when={!tauriAvailable}>
          <p class="error-banner">
            Tauri APIs are unavailable in a plain browser tab. Launch with
            `pnpm tauri dev` to enable scanning, saving, and watcher updates.
          </p>
        </Show>
        <Show when={errorMessage()}>
          {(message) => <p class="error-banner">{message()}</p>}
        </Show>
        <Show when={shouldShowMigrationPrompt()}>
          <section class="migration-banner">
            <div>
              <p class="eyebrow">{UI_STRINGS.app.migrationEyebrow}</p>
              <h2>{UI_STRINGS.app.migrationTitle}</h2>
              <p class="lede">
                {UI_STRINGS.app.migrationSubtitle(migrationCandidates().length)}
              </p>
            </div>
            <div class="hero-actions">
              <Show when={migrationCandidates().length === 1}>
                <button
                  type="button"
                  disabled={migrationBusy()}
                  onClick={() =>
                    void handleImportFromVault(migrationCandidates()[0]?.vaultPath ?? "")
                  }
                >
                  {UI_STRINGS.settings.migrationImportAction}
                </button>
              </Show>
              <button
                type="button"
                class="secondary-button"
                onClick={() => setActiveView("settings")}
              >
                {UI_STRINGS.app.migrationReview}
              </button>
              <button
                type="button"
                class="ghost-button"
                disabled={migrationBusy()}
                onClick={() => void handleDismissMigration()}
              >
                {UI_STRINGS.app.migrationDismiss}
              </button>
            </div>
          </section>
        </Show>
      </section>

      <AppErrorBoundary onReset={() => setErrorMessage(null)}>
        <div class="workspace-shell">
          <Sidebar
            activeFilter={storeState().activeFilter}
            activeView={activeView()}
            allItems={storeState().allItems}
            hasSkillkit={storeState().hasSkillkit}
            projectCounts={projectCounts()}
            toolCounts={toolCounts()}
            toolConfigs={toolConfigs()}
            typeCounts={typeCounts()}
            onFilterSelect={(filter) => skillStore.getState().setFilter(filter)}
            onViewSelect={setActiveView}
          />

          <div class="workspace-main">
            <Show when={activeView() === "browse"}>
              <div class="browse-shell">
                <SkillList
                  items={storeState().filteredItems}
                  searchQuery={storeState().searchQuery}
                  selectedId={selectedId()}
                  sortMode={storeState().sortMode}
                  toolConfigs={toolConfigs()}
                  onSearchChange={(query) => skillStore.getState().setSearch(query)}
                  onSelect={(item) => setSelectedId(item.id)}
                  onSortChange={(mode) => skillStore.getState().setSort(mode)}
                />
                <SkillDetail
                  item={selectedItem()}
                  onDelete={selectedItem() ? handleDeleteItem : undefined}
                  onSaveContent={handleSaveContent}
                  onToggleFavorite={handleToggleFavorite}
                  toolConfigs={toolConfigs()}
                />
              </div>
            </Show>

            <Show when={activeView() === "dashboard"}>
              <DashboardView
                hasSkillkit={storeState().hasSkillkit}
                items={storeState().allItems}
                onPruneStale={() => void handlePruneStale()}
                onRefresh={() => void refreshScan()}
                onScanSessions={() => void handleScanSessions()}
                onUpdateSkills={() => void handleUpdateSkills()}
                refreshPending={refreshPending()}
              />
            </Show>

            <Show when={activeView() === "marketplace"}>
              <MarketplaceView
                packageRunner={settingsLoaded().packageRunner}
                toolConfigs={toolConfigs()}
                onCatalogChanged={async () => {
                  await refreshScan(false, true);
                }}
                onToast={(toast) => pushToast(toast)}
              />
            </Show>

            <Show when={activeView() === "conversations"}>
              <div class="browse-shell">
                <ConversationList
                  store={conversationStore}
                  selectedUuid={selectedConvUuid() ?? undefined}
                  onSelect={(uuid) => setSelectedConvUuid(uuid)}
                />
                <ConversationDetail
                  store={conversationStore}
                  uuid={selectedConvUuid() ?? ""}
                  onBack={() => setSelectedConvUuid(null)}
                  showToast={(msg) => pushToast({ tone: "success", description: msg })}
                />
              </div>
            </Show>

            <Show when={activeView() === "settings"}>
            <SettingsView
              migrationBusy={migrationBusy()}
              migrationCandidates={migrationCandidates()}
              migrationState={migrationState()}
              onDismissMigration={() => void handleDismissMigration()}
              onImportFromVault={(vaultPath) => void handleImportFromVault(vaultPath)}
              onPickVaultForMigration={() => void handlePickVaultForMigration()}
              onCheckForUpdates={() => void handleCheckForUpdates()}
              onInstallUpdate={() => void handleInstallUpdate()}
              settings={settingsLoaded()}
              toolConfigs={toolConfigs()}
              updateState={updateState()}
              onSave={persistSettings}
            />
          </Show>

            <Show when={activeView() === "browse" && storeState().allItems.length === 0}>
              <div class="af-empty-panel">
                <h3>Nothing scanned yet</h3>
                <p>
                  Once the first scan lands, the sidebar, list, and detail panel
                  will lock to the live catalog.
                </p>
              </div>
            </Show>

            <Show when={activeView() === "dashboard" && storeState().allItems.length > 0}>
              <div class="summary-columns">
                <div class="panel">
                  <h2>Scan shape</h2>
                  <ul class="summary-list">
                    {typeSummary().map((entry) => (
                      <li>
                        <span>{entry.label}</span>
                        <code>{entry.count}</code>
                      </li>
                    ))}
                  </ul>
                </div>
                <div class="panel">
                  <h2>Tool coverage</h2>
                  <ul class="summary-list">
                    {toolSummary().map((entry) => (
                      <li>
                        <span>{entry.label}</span>
                        <code>{entry.count}</code>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Show>
          </div>
        </div>
      </AppErrorBoundary>

      <ToastRegion onDismiss={dismissToast} toasts={toasts()} />
    </main>
  );
}

export default App;
