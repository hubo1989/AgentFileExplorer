import { open } from "@tauri-apps/plugin-dialog";
import { writeTextFile } from "@tauri-apps/plugin-fs";
import { createEffect, createSignal, For, onCleanup, Show } from "solid-js";
import {
  ArrowLeft,
  Bot,
  ChevronDown,
  Copy,
  Download,
  Plus,
  Star,
  StarOff,
  Tag,
  User,
  Wrench,
  X,
} from "lucide-solid";
import type { ConversationStore } from "../../lib/conversations/store";
import { generateNoteContent, generateNotePath } from "../../lib/conversations/note-exporter";
import type { ConversationMessage } from "../../lib/types";
import { Icon } from "../ui/Icon";
import { Markdown } from "../ui/Markdown";

interface ConversationDetailProps {
  store: ConversationStore;
  uuid: string;
  onBack?: () => void;
  showToast?: (msg: string) => void;
}

const PAGE_SIZE = 20;

function formatTimestamp(ts: string): string {
  if (!ts) return "";
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ConversationDetail(props: ConversationDetailProps) {
  const [pageLimit, setPageLimit] = createSignal(PAGE_SIZE);
  const [selectedIds, setSelectedIds] = createSignal<Set<number>>(new Set());
  const [tagInput, setTagInput] = createSignal("");
  const [tagInputVisible, setTagInputVisible] = createSignal(false);
  const [copied, setCopied] = createSignal(false);
  const [exportPending, setExportPending] = createSignal(false);

  let tagInputRef: HTMLInputElement | undefined;

  const item = () => props.store.getState().getItem(props.uuid);

  // Reset pagination and selection when conversation changes
  createEffect(() => {
    const currentUuid = props.uuid;
    void currentUuid;
    setPageLimit(PAGE_SIZE);
    setSelectedIds(new Set<number>());
    setTagInputVisible(false);
    setTagInput("");
  });

  const visibleMessages = () => {
    const conversation = item();
    if (!conversation) return [];
    return conversation.messages.slice(0, pageLimit());
  };

  const hasMore = () => {
    const conversation = item();
    if (!conversation) return false;
    return pageLimit() < conversation.messages.length;
  };

  const remainingCount = () => {
    const conversation = item();
    if (!conversation) return 0;
    return Math.max(0, conversation.messages.length - pageLimit());
  };

  const selectedMessages = (): ConversationMessage[] => {
    const conversation = item();
    if (!conversation) return [];
    const ids = selectedIds();
    return conversation.messages.filter((_, i) => ids.has(i));
  };

  function toggleMessageSelection(index: number): void {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      return next;
    });
  }

  function toggleSelectAll(): void {
    const conversation = item();
    if (!conversation) return;
    const ids = selectedIds();
    if (ids.size === conversation.messages.length) {
      setSelectedIds(new Set<number>());
    } else {
      setSelectedIds(new Set(conversation.messages.map((_, i) => i)));
    }
  }

  async function handleCopyResume(): Promise<void> {
    const command = `claude --resume ${props.uuid}`;
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      props.showToast?.("Resume command copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      props.showToast?.("Failed to copy to clipboard");
    }
  }

  async function handleExport(): Promise<void> {
    const conversation = item();
    if (!conversation) return;

    const msgs = selectedMessages();
    if (msgs.length === 0) {
      props.showToast?.("Select messages to export");
      return;
    }

    setExportPending(true);
    try {
      const dir = await open({
        directory: true,
        multiple: false,
        title: "Choose export directory",
      });

      if (typeof dir !== "string" || dir.length === 0) {
        setExportPending(false);
        return;
      }

      const content = generateNoteContent({
        selectedMessages: msgs,
        conversation,
        exportDir: dir,
      });
      const filePath = generateNotePath(conversation, dir);
      await writeTextFile(filePath, content);
      props.showToast?.(`Exported to ${filePath}`);
    } catch (err) {
      props.showToast?.(`Export failed: ${String(err)}`);
    } finally {
      setExportPending(false);
    }
  }

  async function handleAddTag(): Promise<void> {
    const tag = tagInput().trim();
    if (!tag) return;
    await props.store.getState().addCustomTag(props.uuid, tag);
    setTagInput("");
    setTagInputVisible(false);
  }

  function handleTagKeyDown(e: KeyboardEvent): void {
    if (e.key === "Enter") {
      e.preventDefault();
      void handleAddTag();
    } else if (e.key === "Escape") {
      setTagInput("");
      setTagInputVisible(false);
    }
  }

  // Focus tag input when it becomes visible
  createEffect(() => {
    if (tagInputVisible() && tagInputRef) {
      tagInputRef.focus();
    }
  });

  // Subscribe to store changes for reactivity
  const [storeVersion, setStoreVersion] = createSignal(0);
  const unsubscribe = props.store.subscribe(() => {
    setStoreVersion((v) => v + 1);
  });
  onCleanup(unsubscribe);

  // Consume storeVersion to track reactivity
  void storeVersion();

  return (
    <section class="af-view-panel af-conversation-detail">
      <Show
        when={item()}
        fallback={
          <div class="af-detail-empty">
            <Icon name="scroll-text" size={28} />
            <p>Conversation not found</p>
          </div>
        }
      >
        {(itemAccessor) => {
          const conversation = itemAccessor();

          return (
            <>
              {/* Toolbar */}
              <div class="af-detail-header">
                <div class="af-detail-heading">
                  <div class="af-detail-title-row">
                    <Show when={props.onBack}>
                      <button
                        type="button"
                        class="af-icon-button"
                        aria-label="Back"
                        onClick={props.onBack}
                      >
                        <ArrowLeft size={16} />
                      </button>
                    </Show>
                    <h2 class="af-conversation-title">{conversation.title}</h2>
                  </div>
                </div>

                <div class="af-detail-actions">
                  <button
                    type="button"
                    class="af-icon-button"
                    aria-label={conversation.isFavorite ? "Unfavorite" : "Favorite"}
                    onClick={() => void props.store.getState().toggleFavorite(props.uuid)}
                  >
                    {conversation.isFavorite ? (
                      <Star size={16} fill="currentColor" />
                    ) : (
                      <StarOff size={16} />
                    )}
                  </button>
                  <button
                    type="button"
                    class="af-icon-button"
                    aria-label="Copy resume command"
                    onClick={() => void handleCopyResume()}
                  >
                    <Copy size={16} />
                    <Show when={copied()}>
                      <span class="af-copied-badge">Copied</span>
                    </Show>
                  </button>
                  <button
                    type="button"
                    class="af-icon-button"
                    aria-label="Export selected messages"
                    onClick={() => void handleExport()}
                    disabled={exportPending()}
                  >
                    <Download size={16} />
                  </button>
                </div>
              </div>

              {/* Meta bar */}
              <div class="af-detail-meta">
                <span class="af-meta-item">
                  <FolderGit2Icon />
                  {conversation.project}
                </span>
                <span class="af-meta-divider" />
                <span class="af-meta-item">
                  {conversation.messageCount} messages
                </span>
                <span class="af-meta-divider" />
                <span class="af-meta-item">
                  {formatTimestamp(conversation.firstTimestamp)}
                  {" — "}
                  {formatTimestamp(conversation.lastTimestamp)}
                </span>
              </div>

              {/* Tag bar */}
              <div class="af-tag-bar">
                <Tag size={14} class="af-tag-icon" />
                <For each={conversation.tags}>
                  {(tag) => (
                    <span class="af-tag-chip af-tag-auto">{tag}</span>
                  )}
                </For>
                <For each={conversation.customTags}>
                  {(tag) => (
                    <span class="af-tag-chip af-tag-custom">
                      {tag}
                      <button
                        type="button"
                        class="af-tag-remove"
                        aria-label={`Remove tag ${tag}`}
                        onClick={() => void props.store.getState().removeCustomTag(props.uuid, tag)}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  )}
                </For>
                <Show when={tagInputVisible()}>
                  <input
                    ref={tagInputRef}
                    type="text"
                    class="af-tag-input"
                    placeholder="Tag name"
                    value={tagInput()}
                    onInput={(e) => setTagInput(e.currentTarget.value)}
                    onKeyDown={handleTagKeyDown}
                    onBlur={() => {
                      if (!tagInput().trim()) setTagInputVisible(false);
                    }}
                  />
                </Show>
                <Show when={!tagInputVisible()}>
                  <button
                    type="button"
                    class="af-icon-button af-tag-add-btn"
                    aria-label="Add tag"
                    onClick={() => setTagInputVisible(true)}
                  >
                    <Plus size={14} />
                  </button>
                </Show>
              </div>

              {/* Selection controls */}
              <div class="af-selection-bar">
                <label class="af-select-all-label">
                  <input
                    type="checkbox"
                    checked={
                      conversation.messages.length > 0 &&
                      selectedIds().size === conversation.messages.length
                    }
                    onChange={toggleSelectAll}
                  />
                  <span>Select all ({selectedIds().size}/{conversation.messages.length})</span>
                </label>
                <Show when={selectedIds().size > 0}>
                  <span class="af-selected-count">
                    {selectedIds().size} selected for export
                  </span>
                </Show>
              </div>

              {/* Message list */}
              <div class="af-message-list">
                <For each={visibleMessages()}>
                  {(msg, index) => {
                    const originalIndex = () => {
                      // index() is the index within visibleMessages which is sliced from 0..pageLimit
                      return index();
                    };

                    return (
                      <div
                        class={[
                          "af-message",
                          `af-message-${msg.role}`,
                          selectedIds().has(originalIndex()) ? "af-message-selected" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <div class="af-message-header">
                          <div class="af-message-role">
                            <Show when={msg.role === "human"} fallback={<Bot size={16} />}>
                              <User size={16} />
                            </Show>
                            <span>{msg.role === "human" ? "You" : "Claude"}</span>
                          </div>
                          <div class="af-message-tools">
                            <Show when={msg.toolCalls && msg.toolCalls.length > 0}>
                              <For each={msg.toolCalls}>
                                {(tool) => (
                                  <span class="af-tool-call-badge">
                                    <Wrench size={12} />
                                    {tool}
                                  </span>
                                )}
                              </For>
                            </Show>
                          </div>
                          <span class="af-message-time">
                            {formatTimestamp(msg.timestamp)}
                          </span>
                          <label class="af-message-select">
                            <input
                              type="checkbox"
                              checked={selectedIds().has(originalIndex())}
                              onChange={() => toggleMessageSelection(originalIndex())}
                            />
                          </label>
                        </div>
                        <div class="af-message-body">
                          <Markdown content={msg.text} class="af-message-markdown" />
                        </div>
                      </div>
                    );
                  }}
                </For>
              </div>

              {/* Pagination */}
              <Show when={hasMore()}>
                <div class="af-pagination-bar">
                  <button
                    type="button"
                    class="secondary-button"
                    onClick={() => setPageLimit((prev) => prev + PAGE_SIZE)}
                  >
                    <ChevronDown size={14} />
                    Show next {Math.min(PAGE_SIZE, remainingCount())} messages
                  </button>
                  <button
                    type="button"
                    class="ghost-button"
                    onClick={() => setPageLimit(conversation.messages.length)}
                  >
                    Show all ({conversation.messages.length})
                  </button>
                </div>
              </Show>
            </>
          );
        }}
      </Show>
    </section>
  );
}

function FolderGit2Icon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="13" r="2" />
      <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
      <path d="M14 13h3" />
      <path d="M7 13h3" />
    </svg>
  );
}
