import { createEffect, createMemo, createSignal, For, onMount, Show } from "solid-js";
import {
  fetchSkillContent,
  getPopularSkills,
  installSkill,
  removeSkill,
  searchSkills,
  TOOL_TO_AGENT,
  type MarketplaceSkill,
  VALID_AGENTS,
} from "../../lib/marketplace";
import { UI_STRINGS } from "../../lib/strings";
import type { ToolConfig } from "../../lib/types";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { Markdown } from "../ui/Markdown";

interface MarketplaceViewProps {
  packageRunner: "auto" | "npx" | "bunx";
  toolConfigs: ToolConfig[];
  onCatalogChanged: () => Promise<void> | void;
  onToast: (toast: {
    tone: "info" | "success" | "error";
    title?: string;
    description: string;
  }) => void;
}

function formatInstalls(installs: number): string {
  if (installs >= 1000) {
    return `${(installs / 1000).toFixed(1)}k`;
  }
  return String(installs);
}

function buildDefaultAgents(toolConfigs: ToolConfig[]): string[] {
  const agentIds = new Set<string>();

  for (const tool of toolConfigs) {
    if (!tool.isInstalled()) {
      continue;
    }
    const mapped = TOOL_TO_AGENT[tool.id];
    if (mapped) {
      agentIds.add(mapped);
    }
  }

  return agentIds.size > 0 ? [...agentIds] : ["claude-code"];
}

export function MarketplaceView(props: MarketplaceViewProps) {
  const [query, setQuery] = createSignal("");
  const [results, setResults] = createSignal<MarketplaceSkill[]>([]);
  const [selectedSkillId, setSelectedSkillId] = createSignal<string | null>(null);
  const [loadingList, setLoadingList] = createSignal(true);
  const [loadingPreview, setLoadingPreview] = createSignal(false);
  const [installDialogOpen, setInstallDialogOpen] = createSignal(false);
  const [globalInstall, setGlobalInstall] = createSignal(false);
  const [selectedAgents, setSelectedAgents] = createSignal<string[]>(
    buildDefaultAgents(props.toolConfigs),
  );
  const [busyAction, setBusyAction] = createSignal<"install" | "remove" | null>(null);

  const selectedSkill = createMemo(
    () => results().find((skill) => skill.id === selectedSkillId()) ?? null,
  );

  async function loadPopular(): Promise<void> {
    setLoadingList(true);
    const skills = await getPopularSkills();
    setResults(skills);
    setSelectedSkillId((current) => current ?? skills[0]?.id ?? null);
    setLoadingList(false);
  }

  async function loadSearch(nextQuery: string): Promise<void> {
    if (nextQuery.trim().length < 2) {
      await loadPopular();
      return;
    }

    setLoadingList(true);
    const skills = await searchSkills(nextQuery.trim());
    setResults(skills);
    setSelectedSkillId(skills[0]?.id ?? null);
    setLoadingList(false);
  }

  onMount(() => {
    void loadPopular();
  });

  createEffect(() => {
    const nextQuery = query();
    const timeout = window.setTimeout(() => {
      void loadSearch(nextQuery);
    }, 300);

    return () => window.clearTimeout(timeout);
  });

  createEffect(() => {
    const skill = selectedSkill();
    if (!skill || skill.content) {
      return;
    }

    setLoadingPreview(true);
    void fetchSkillContent(skill.source, skill.name, skill.skillId).then((content) => {
      setResults((currentResults) =>
        currentResults.map((entry) =>
          entry.id === skill.id ? { ...entry, content: content ?? undefined } : entry,
        ),
      );
      setLoadingPreview(false);
    });
  });

  function toggleAgent(agentId: string): void {
    setSelectedAgents((current) =>
      current.includes(agentId)
        ? current.filter((entry) => entry !== agentId)
        : [...current, agentId],
    );
  }

  async function confirmInstall(): Promise<void> {
    const skill = selectedSkill();
    if (!skill) {
      return;
    }

    setBusyAction("install");
    const result = await installSkill(skill.source, selectedAgents(), {
      global: globalInstall(),
      runner: props.packageRunner,
    });
    setBusyAction(null);
    setInstallDialogOpen(false);

    if (result.success) {
      props.onToast({
        tone: "success",
        title: skill.name,
        description: UI_STRINGS.toasts.installSuccess(skill.name),
      });
      setResults((currentResults) =>
        currentResults.map((entry) =>
          entry.id === skill.id ? { ...entry, installed: true } : entry,
        ),
      );
      await props.onCatalogChanged();
    } else {
      props.onToast({
        tone: "error",
        title: skill.name,
        description: UI_STRINGS.toasts.installError(skill.name),
      });
    }
  }

  async function handleRemove(): Promise<void> {
    const skill = selectedSkill();
    if (!skill) {
      return;
    }

    setBusyAction("remove");
    const result = await removeSkill(skill.name, props.packageRunner);
    setBusyAction(null);

    if (result.success) {
      props.onToast({
        tone: "success",
        title: skill.name,
        description: UI_STRINGS.toasts.removeSuccess(skill.name),
      });
      setResults((currentResults) =>
        currentResults.map((entry) =>
          entry.id === skill.id ? { ...entry, installed: false } : entry,
        ),
      );
      await props.onCatalogChanged();
    } else {
      props.onToast({
        tone: "error",
        title: skill.name,
        description: UI_STRINGS.toasts.removeError(skill.name),
      });
    }
  }

  return (
    <section class="af-view-panel af-marketplace-view">
      <div class="af-view-header">
        <div>
          <p class="af-view-eyebrow">{UI_STRINGS.sidebar.marketplace}</p>
          <h2>{UI_STRINGS.marketplace.title}</h2>
          <p>{UI_STRINGS.marketplace.subtitle}</p>
        </div>
      </div>

      <div class="af-marketplace-search">
        <label class="af-search-field">
          <Icon name="shopping-bag" size={14} />
          <input
            type="search"
            value={query()}
            placeholder={UI_STRINGS.marketplace.searchPlaceholder}
            onInput={(event) => setQuery(event.currentTarget.value)}
          />
        </label>
      </div>

      <div class="af-marketplace-shell">
        <div class="af-marketplace-list">
          <Show
            when={!loadingList()}
            fallback={<div class="af-empty-panel">{UI_STRINGS.marketplace.loading}</div>}
          >
            <Show
              when={results().length > 0}
              fallback={<div class="af-empty-panel">{UI_STRINGS.marketplace.noResults}</div>}
            >
              <Show when={query().trim().length < 2}>
                <div class="af-marketplace-section-title">
                  {UI_STRINGS.marketplace.popular}
                </div>
              </Show>
              <For each={results()}>
                {(skill) => (
                  <button
                    type="button"
                    class={`af-marketplace-card${
                      selectedSkillId() === skill.id ? " is-selected" : ""
                    }`}
                    onClick={() => setSelectedSkillId(skill.id)}
                  >
                    <div class="af-marketplace-card-header">
                      <strong>{skill.name}</strong>
                      <Show when={skill.installed}>
                        <span class="af-pill af-pill-success">
                          {UI_STRINGS.marketplace.installed}
                        </span>
                      </Show>
                    </div>
                    <p>{skill.source}</p>
                    <div class="af-marketplace-meta">
                      <span class="af-pill af-pill-tool">
                        {formatInstalls(skill.installs)} installs
                      </span>
                    </div>
                  </button>
                )}
              </For>
            </Show>
          </Show>
        </div>

        <div class="af-marketplace-preview">
          <Show
            when={selectedSkill()}
            fallback={
              <div class="af-empty-panel">{UI_STRINGS.marketplace.previewHint}</div>
            }
          >
            {(skillAccessor) => {
              const skill = skillAccessor();
              return (
                <>
                  <div class="af-marketplace-preview-header">
                    <div>
                      <h3>{skill.name}</h3>
                      <p>{skill.source}</p>
                    </div>
                    <div class="af-marketplace-preview-actions">
                      <Show
                        when={skill.installed}
                        fallback={
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAgents(buildDefaultAgents(props.toolConfigs));
                              setGlobalInstall(false);
                              setInstallDialogOpen(true);
                            }}
                          >
                            {busyAction() === "install"
                              ? "Installing..."
                              : UI_STRINGS.marketplace.install}
                          </button>
                        }
                      >
                        <button type="button" onClick={() => void handleRemove()}>
                          {busyAction() === "remove"
                            ? "Removing..."
                            : UI_STRINGS.marketplace.uninstall}
                        </button>
                      </Show>
                    </div>
                  </div>

                  <div class="af-marketplace-preview-body">
                    <Show
                      when={!loadingPreview() || skill.content}
                      fallback={
                        <div class="af-empty-panel">
                          {UI_STRINGS.marketplace.loadingPreview}
                        </div>
                      }
                    >
                      <Show
                        when={skill.content}
                        fallback={
                          <div class="af-empty-panel">
                            {UI_STRINGS.marketplace.previewHint}
                          </div>
                        }
                      >
                        <Markdown content={skill.content ?? ""} />
                      </Show>
                    </Show>
                  </div>
                </>
              );
            }}
          </Show>
        </div>
      </div>

      <Show when={installDialogOpen() && selectedSkill()}>
        <Dialog
          open={installDialogOpen()}
          title={UI_STRINGS.marketplace.dialogTitle(selectedSkill()?.name ?? "")}
          description={UI_STRINGS.marketplace.dialogDescription}
          onClose={() => setInstallDialogOpen(false)}
        >
          <div class="af-install-dialog">
            <label class="af-checkbox-row">
              <input
                type="checkbox"
                checked={globalInstall()}
                onChange={(event) => setGlobalInstall(event.currentTarget.checked)}
              />
              <span>{UI_STRINGS.marketplace.globalInstall}</span>
            </label>
            <div class="af-install-agent-list">
              <For each={VALID_AGENTS}>
                {(agent) => (
                  <label class="af-checkbox-row">
                    <input
                      type="checkbox"
                      checked={selectedAgents().includes(agent.id)}
                      onChange={() => toggleAgent(agent.id)}
                    />
                    <span>{agent.label}</span>
                  </label>
                )}
              </For>
            </div>
            <div class="dialog-actions">
              <button
                type="button"
                class="secondary-button"
                onClick={() => setInstallDialogOpen(false)}
              >
                Cancel
              </button>
              <button type="button" onClick={() => void confirmInstall()}>
                {busyAction() === "install"
                  ? "Installing..."
                  : UI_STRINGS.marketplace.confirmInstall}
              </button>
            </div>
          </div>
        </Dialog>
      </Show>
    </section>
  );
}
