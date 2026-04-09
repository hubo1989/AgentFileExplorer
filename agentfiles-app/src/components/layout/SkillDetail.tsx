import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { createEffect, createSignal, For, Show } from "solid-js";
import { formatLastUsed } from "../../lib/skillkit";
import { UI_STRINGS } from "../../lib/strings";
import type { SkillItem, ToolConfig } from "../../lib/types";
import { Dialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";
import { Markdown } from "../ui/Markdown";
import { SkillEditor } from "../ui/SkillEditor";

interface SkillDetailProps {
  item: SkillItem | null;
  onDelete?: (item: SkillItem) => Promise<void> | void;
  onReveal?: (item: SkillItem) => Promise<void> | void;
  onSaveContent: (item: SkillItem, content: string) => Promise<void> | void;
  onToggleFavorite: (item: SkillItem) => Promise<void> | void;
  toolConfigs?: ToolConfig[];
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function formatSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function SkillDetail(props: SkillDetailProps) {
  const [isEditing, setIsEditing] = createSignal(false);
  const [draftContent, setDraftContent] = createSignal("");
  const [savePending, setSavePending] = createSignal(false);
  const [deleteOpen, setDeleteOpen] = createSignal(false);
  const toolMap = () =>
    new Map((props.toolConfigs ?? []).map((tool) => [tool.id, tool] as const));

  createEffect(() => {
    const currentItem = props.item;
    setIsEditing(false);
    setDraftContent(currentItem?.content ?? "");
    setDeleteOpen(false);
    setSavePending(false);
  });

  async function handleSave(): Promise<void> {
    const currentItem = props.item;
    if (!currentItem) {
      return;
    }

    setSavePending(true);
    try {
      await props.onSaveContent(currentItem, draftContent());
      setIsEditing(false);
    } finally {
      setSavePending(false);
    }
  }

  async function handleReveal(): Promise<void> {
    if (!props.item) {
      return;
    }

    if (props.onReveal) {
      await props.onReveal(props.item);
      return;
    }

    await revealItemInDir(props.item.filePath);
  }

  return (
    <section class="af-detail-panel">
      <Show
        when={props.item}
        fallback={
          <div class="af-detail-empty">
            <Icon name="file-text" size={28} />
            <p>{UI_STRINGS.detail.empty}</p>
          </div>
        }
      >
        {(itemAccessor) => {
          const item = itemAccessor();
          const tokenEstimate = estimateTokens(item.content);
          const toolChips = item.tools
            .map((toolId) => toolMap().get(toolId))
            .filter(Boolean) as ToolConfig[];

          return (
            <>
              <div class="af-detail-header">
                <div class="af-detail-heading">
                  <div class="af-detail-title-row">
                    <h2>{item.name}</h2>
                    <div class="af-detail-tool-row">
                      <For each={toolChips}>
                        {(tool) => (
                          <span class="af-tool-chip">
                            <Icon
                              toolId={tool.id}
                              name={tool.icon as never}
                              size={14}
                            />
                            <span>{tool.name}</span>
                          </span>
                        )}
                      </For>
                    </div>
                  </div>
                  <Show when={item.description}>
                    <p class="af-detail-description">{item.description}</p>
                  </Show>
                </div>

                <div class="af-detail-actions">
                  <button
                    type="button"
                    class="af-icon-button"
                    aria-label={UI_STRINGS.detail.toggleFavorite}
                    onClick={() => void props.onToggleFavorite(item)}
                  >
                    <Icon name={item.isFavorite ? "star" : "star-off"} size={16} />
                  </button>
                  <button
                    type="button"
                    class="af-icon-button"
                    aria-label={
                      isEditing() ? UI_STRINGS.detail.preview : UI_STRINGS.detail.edit
                    }
                    onClick={() => setIsEditing((editing) => !editing)}
                  >
                    <Icon name={isEditing() ? "eye" : "pencil"} size={16} />
                  </button>
                  <button
                    type="button"
                    class="af-icon-button"
                    aria-label={UI_STRINGS.detail.reveal}
                    onClick={() => void handleReveal()}
                  >
                    <Icon name="folder-open" size={16} />
                  </button>
                  <Show when={props.onDelete}>
                    <button
                      type="button"
                      class="af-icon-button af-danger-button"
                      aria-label={UI_STRINGS.detail.delete}
                      onClick={() => setDeleteOpen(true)}
                    >
                      <Icon name="trash-2" size={16} />
                    </button>
                  </Show>
                </div>
              </div>

              <div class="af-detail-meta">
                <span>{formatSize(item.fileSize)}</span>
                <span>{item.content.length} chars</span>
                <span>~{tokenEstimate} tokens</span>
                <span>{formatDate(item.lastModified)}</span>
                <span class={`af-pill af-pill-type af-pill-${item.type}`}>{item.type}</span>
                <Show when={item.usage?.isHeavy}>
                  <span class="af-pill af-pill-heavy">heavy</span>
                </Show>
                <Show when={item.usage?.isStale}>
                  <span class="af-pill af-pill-stale">stale</span>
                </Show>
                <Show when={item.warnings?.oversized}>
                  <span class="af-pill af-pill-warn">oversized</span>
                </Show>
              </div>

              <div class="af-detail-content">
                <div class="af-detail-info">
                  <div class="af-detail-section">
                    <h3>Frontmatter</h3>
                    <div class="af-frontmatter-grid">
                      <div class="af-frontmatter-row">
                        <strong>path</strong>
                        <span>{item.filePath}</span>
                      </div>
                      <For each={Object.entries(item.frontmatter)}>
                        {([key, value]) => (
                          <div class="af-frontmatter-row">
                            <strong>{key}</strong>
                            <span>
                              {typeof value === "string"
                                ? value
                                : JSON.stringify(value)}
                            </span>
                          </div>
                        )}
                      </For>
                    </div>
                  </div>

                  <Show
                    when={
                      item.warnings?.oversized ||
                      item.warnings?.longDesc ||
                      (item.conflicts?.length ?? 0) > 0
                    }
                  >
                    <div class="af-detail-section">
                      <h3>{UI_STRINGS.detail.warnings}</h3>
                      <div class="af-warning-stack">
                        <Show when={item.warnings?.oversized}>
                          <div class="af-warning-card">
                            <Icon name="triangle-alert" size={16} />
                            <span>{item.warnings?.lineCount} lines; trim if possible.</span>
                          </div>
                        </Show>
                        <Show when={item.warnings?.longDesc}>
                          <div class="af-warning-card">
                            <Icon name="triangle-alert" size={16} />
                            <span>
                              Description is {item.warnings?.descChars} characters long.
                            </span>
                          </div>
                        </Show>
                        <Show when={(item.conflicts?.length ?? 0) > 0}>
                          <div class="af-warning-card">
                            <Icon name="triangle-alert" size={16} />
                            <span>
                              Conflicts with{" "}
                              {item.conflicts?.map((conflict) => conflict.skillName).join(", ")}
                              .
                            </span>
                          </div>
                        </Show>
                      </div>
                    </div>
                  </Show>

                  <Show when={item.usage}>
                    <div class="af-detail-section">
                      <h3>Usage</h3>
                      <div class="af-usage-grid">
                        <div>
                          <strong>{item.usage?.uses ?? 0}</strong>
                          <span>{UI_STRINGS.detail.uses}</span>
                        </div>
                        <div>
                          <strong>{formatLastUsed(item.usage?.lastUsed ?? null)}</strong>
                          <span>{UI_STRINGS.detail.lastUsed}</span>
                        </div>
                      </div>
                    </div>
                  </Show>

                  <Show when={(item.conflicts?.length ?? 0) > 0}>
                    <div class="af-detail-section">
                      <h3>{UI_STRINGS.detail.conflicts}</h3>
                      <div class="af-conflict-list">
                        <For each={item.conflicts}>
                          {(conflict) => (
                            <div class="af-conflict-row">
                              <span>{conflict.skillName}</span>
                              <span>{Math.round(conflict.similarity * 100)}%</span>
                            </div>
                          )}
                        </For>
                      </div>
                    </div>
                  </Show>
                </div>

                <div class="af-detail-preview-shell">
                  <Show
                    when={!isEditing()}
                    fallback={
                      <div class="af-editor-shell">
                        <SkillEditor
                          initialContent={draftContent()}
                          onSave={() => void handleSave()}
                          onChange={setDraftContent}
                        />
                        <div class="af-editor-actions">
                          <button
                            type="button"
                            onClick={() => void handleSave()}
                            disabled={savePending()}
                            aria-label={UI_STRINGS.detail.save}
                          >
                            {savePending() ? "Saving..." : UI_STRINGS.detail.save}
                          </button>
                        </div>
                      </div>
                    }
                  >
                    <Markdown content={item.content} class="af-detail-markdown" />
                  </Show>
                </div>
              </div>

              <Show when={deleteOpen() && props.onDelete}>
                <Dialog
                  open={deleteOpen()}
                  title={UI_STRINGS.detail.confirmDeleteTitle}
                  description={UI_STRINGS.detail.confirmDeleteDescription}
                  onClose={() => setDeleteOpen(false)}
                >
                  <div class="dialog-actions">
                    <button
                      type="button"
                      class="secondary-button"
                      onClick={() => setDeleteOpen(false)}
                    >
                      {UI_STRINGS.detail.cancelDelete}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void props.onDelete?.(item);
                        setDeleteOpen(false);
                      }}
                    >
                      {UI_STRINGS.detail.confirmDelete}
                    </button>
                  </div>
                </Dialog>
              </Show>
            </>
          );
        }}
      </Show>
    </section>
  );
}
