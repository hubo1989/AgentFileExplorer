import { createSignal, For } from "solid-js";
import type { ObsidianMigrationCandidate } from "../../lib/obsidianMigration";
import type { MigrationState } from "../../lib/settings";
import { UI_STRINGS } from "../../lib/strings";
import type { ChopsSettings, ToolConfig } from "../../lib/types";
import type { AppUpdateState } from "../../lib/updater";
import { FormRow } from "../ui/FormRow";

interface SettingsViewProps {
  settings: ChopsSettings;
  toolConfigs: ToolConfig[];
  migrationState?: MigrationState;
  migrationCandidates?: ObsidianMigrationCandidate[];
  migrationBusy?: boolean;
  onDismissMigration?: () => Promise<void> | void;
  onImportFromVault?: (vaultPath: string) => Promise<void> | void;
  onPickVaultForMigration?: () => Promise<void> | void;
  updateState?: AppUpdateState;
  onCheckForUpdates?: () => Promise<void> | void;
  onInstallUpdate?: () => Promise<void> | void;
  onSave: (nextSettings: ChopsSettings) => Promise<void> | void;
}

export function SettingsView(props: SettingsViewProps) {
  const [customPathsText, setCustomPathsText] = createSignal(
    props.settings.customScanPaths.join("\n"),
  );
  const [projectsHome, setProjectsHome] = createSignal(props.settings.projectsHomeDir);

  function updateSettings(patch: Partial<ChopsSettings>): void {
    void props.onSave({
      ...props.settings,
      ...patch,
    });
  }

  function renderUpdateMessage(state: AppUpdateState | undefined): string {
    switch (state?.kind) {
      case "checking":
        return UI_STRINGS.settings.updaterChecking;
      case "unconfigured":
        return UI_STRINGS.settings.updaterUnconfigured;
      case "up-to-date":
        return UI_STRINGS.settings.updaterUpToDate;
      case "available":
        return UI_STRINGS.settings.updaterAvailable(state.version);
      case "installing":
        return UI_STRINGS.settings.updaterInstalling(state.version);
      case "installed":
        return UI_STRINGS.settings.updaterInstalled(state.version);
      case "error":
        return UI_STRINGS.settings.updaterError(state.message);
      case "idle":
      default:
        return UI_STRINGS.settings.updaterIdle;
    }
  }

  return (
    <section class="af-view-panel af-settings-view">
      <div class="af-view-header">
        <div>
          <p class="af-view-eyebrow">{UI_STRINGS.app.settings}</p>
          <h2>{UI_STRINGS.settings.title}</h2>
          <p>{UI_STRINGS.settings.subtitle}</p>
        </div>
      </div>

      <div class="af-settings-stack">
        <section class="af-settings-updater" aria-labelledby="updates-title">
          <div class="af-settings-migration-copy">
            <h3 id="updates-title">{UI_STRINGS.settings.updaterTitle}</h3>
            <p>{UI_STRINGS.settings.updaterDescription}</p>
          </div>

          <div class="af-settings-migration-status">
            <p>{renderUpdateMessage(props.updateState)}</p>
            {props.updateState?.kind === "available" && props.updateState.notes ? (
              <p class="af-settings-migration-meta">{props.updateState.notes}</p>
            ) : null}
            <div class="af-settings-migration-actions">
              <button type="button" onClick={() => void props.onCheckForUpdates?.()}>
                {UI_STRINGS.settings.updaterCheck}
              </button>
              <button
                type="button"
                class="secondary-button"
                disabled={props.updateState?.kind !== "available"}
                onClick={() => void props.onInstallUpdate?.()}
              >
                {UI_STRINGS.settings.updaterInstall}
              </button>
            </div>
          </div>
        </section>

        <section class="af-settings-migration" aria-labelledby="migration-title">
          <div class="af-settings-migration-copy">
            <h3 id="migration-title">{UI_STRINGS.settings.migrationTitle}</h3>
            <p>{UI_STRINGS.settings.migrationDescription}</p>
          </div>

          {props.migrationState?.obsidianImportCompleted ? (
            <div class="af-settings-migration-status">
              <p>
                {UI_STRINGS.settings.migrationCompleted(
                  props.migrationState.sourceVaultPath ?? "",
                )}
              </p>
              {props.migrationState.importedAt ? (
                <p class="af-settings-migration-meta">
                  {UI_STRINGS.settings.migrationImportedAt(
                    props.migrationState.importedAt,
                  )}
                </p>
              ) : null}
            </div>
          ) : (
            <div class="af-settings-migration-status">
              <p class="af-settings-migration-meta">
                {props.migrationCandidates?.length
                  ? UI_STRINGS.settings.migrationDetected
                  : UI_STRINGS.settings.migrationEmpty}
              </p>

              {props.migrationCandidates?.length ? (
                <ul class="af-settings-migration-list">
                  <For each={props.migrationCandidates}>
                    {(candidate) => (
                      <li class="af-settings-migration-item">
                        <code>{candidate.vaultPath}</code>
                        <button
                          type="button"
                          disabled={props.migrationBusy}
                          onClick={() => void props.onImportFromVault?.(candidate.vaultPath)}
                        >
                          {UI_STRINGS.settings.migrationImportAction}
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
              ) : null}

              <div class="af-settings-migration-actions">
                <button
                  type="button"
                  class="secondary-button"
                  disabled={props.migrationBusy}
                  onClick={() => void props.onPickVaultForMigration?.()}
                >
                  {UI_STRINGS.settings.migrationChooseAction}
                </button>
                {props.onDismissMigration ? (
                  <button
                    type="button"
                    class="ghost-button"
                    disabled={props.migrationBusy}
                    onClick={() => void props.onDismissMigration?.()}
                  >
                    {UI_STRINGS.settings.migrationDismissAction}
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </section>

        <FormRow
          inputId="watch-enabled"
          label={UI_STRINGS.settings.watcherLabel}
          description={UI_STRINGS.settings.watcherDescription}
        >
          <input
            id="watch-enabled"
            type="checkbox"
            checked={props.settings.watchEnabled}
            onChange={(event) =>
              updateSettings({ watchEnabled: event.currentTarget.checked })
            }
          />
        </FormRow>

        <FormRow
          inputId="watch-debounce"
          label={UI_STRINGS.settings.debounceLabel}
          description={UI_STRINGS.settings.debounceDescription}
        >
          <input
            id="watch-debounce"
            type="number"
            min="100"
            value={props.settings.watchDebounceMs}
            onChange={(event) =>
              updateSettings({
                watchDebounceMs: Math.max(
                  100,
                  Number.parseInt(event.currentTarget.value, 10) || 100,
                ),
              })
            }
          />
        </FormRow>

        <FormRow
          inputId="package-runner"
          label={UI_STRINGS.settings.packageRunnerLabel}
          description={UI_STRINGS.settings.packageRunnerDescription}
        >
          <select
            id="package-runner"
            value={props.settings.packageRunner}
            onChange={(event) =>
              updateSettings({
                packageRunner: event.currentTarget.value as ChopsSettings["packageRunner"],
              })
            }
          >
            <option value="auto">Auto-detect</option>
            <option value="npx">npx</option>
            <option value="bunx">bunx</option>
          </select>
        </FormRow>

        <FormRow
          inputId="project-scan-enabled"
          label={UI_STRINGS.settings.projectsLabel}
          description={UI_STRINGS.settings.projectsDescription}
        >
          <input
            id="project-scan-enabled"
            type="checkbox"
            checked={props.settings.projectScanEnabled}
            onChange={(event) =>
              updateSettings({ projectScanEnabled: event.currentTarget.checked })
            }
          />
        </FormRow>

        <FormRow
          inputId="projects-home"
          label={UI_STRINGS.settings.projectsHomeLabel}
          description={UI_STRINGS.settings.projectsHomeDescription}
        >
          <input
            id="projects-home"
            type="text"
            value={projectsHome()}
            onInput={(event) => setProjectsHome(event.currentTarget.value)}
            onBlur={() => updateSettings({ projectsHomeDir: projectsHome().trim() })}
          />
        </FormRow>

        <FormRow
          inputId="custom-paths"
          label={UI_STRINGS.settings.customPathsLabel}
          description={UI_STRINGS.settings.customPathsDescription}
        >
          <textarea
            id="custom-paths"
            class="af-settings-textarea"
            value={customPathsText()}
            onInput={(event) => setCustomPathsText(event.currentTarget.value)}
            onBlur={() =>
              updateSettings({
                customScanPaths: customPathsText()
                  .split("\n")
                  .map((path) => path.trim())
                  .filter(Boolean),
              })
            }
          />
        </FormRow>

        <section class="af-settings-tools">
          <h3>{UI_STRINGS.settings.toolsHeading}</h3>
          <div class="af-settings-tool-list">
            <For each={props.toolConfigs}>
              {(tool) => {
                const toolState = props.settings.tools[tool.id] ?? {
                  enabled: true,
                  customPaths: [],
                };

                return (
                  <FormRow
                    inputId={`tool-${tool.id}`}
                    label={tool.name}
                    description={tool.isInstalled() ? "Installed" : "Not detected"}
                  >
                    <input
                      id={`tool-${tool.id}`}
                      type="checkbox"
                      checked={tool.isInstalled() && toolState.enabled}
                      disabled={!tool.isInstalled()}
                      onChange={(event) =>
                        updateSettings({
                          tools: {
                            ...props.settings.tools,
                            [tool.id]: {
                              ...toolState,
                              enabled: event.currentTarget.checked,
                            },
                          },
                        })
                      }
                    />
                  </FormRow>
                );
              }}
            </For>
          </div>
        </section>
      </div>
    </section>
  );
}
