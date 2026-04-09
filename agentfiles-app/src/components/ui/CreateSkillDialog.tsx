import {
  createSignal,
  For,
  Show,
  type JSX,
} from "solid-js";
import {
  ArrowLeft,
  Bot,
  Check,
  FileCode2,
  Terminal,
  Wand2,
} from "lucide-solid";
import { Dialog } from "./Dialog";
import type { ToolConfig } from "../../lib/types";
import { mkdir, writeTextFile } from "@tauri-apps/plugin-fs";
import safeDump from "js-yaml";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface CreateSkillDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (filePath: string) => void;
  toolConfigs: ToolConfig[];
}

type SkillKind = "skill" | "command" | "agent";

const STEP_TITLES = ["Choose Tool", "Choose Type", "Name & Create"] as const;

const KIND_OPTIONS: {
  kind: SkillKind;
  label: string;
  description: string;
  icon: typeof FileCode2;
}[] = [
  {
    kind: "skill",
    label: "Skill",
    description: "Reusable instruction set triggered by name or keyword.",
    icon: FileCode2,
  },
  {
    kind: "command",
    label: "Command",
    description: "Slash-command that executes a specific workflow.",
    icon: Terminal,
  },
  {
    kind: "agent",
    label: "Agent",
    description: "Autonomous agent with its own persona and goals.",
    icon: Bot,
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const LOWERCASE_HYPHEN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

function validateName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return "Name is required.";
  if (trimmed.length > 64) return "Max 64 characters.";
  if (!LOWERCASE_HYPHEN_RE.test(trimmed)) {
    return "Use lowercase letters, numbers, and hyphens only.";
  }
  return null;
}

function resolveSkillDir(tool: ToolConfig, kind: SkillKind): string | null {
  const candidates =
    kind === "agent" ? tool.agentPaths : tool.paths.filter((p) => p.type === kind);
  // Prefer directory-with-skillmd pattern (needs a sub-directory)
  const dirPattern = candidates.find(
    (p) => p.pattern === "directory-with-skillmd",
  );
  if (dirPattern) return dirPattern.baseDir;
  // Fall back to first matching path
  return candidates[0]?.baseDir ?? null;
}

function buildTemplate(name: string): string {
  const frontmatter = safeDump(
    { name, description: "", version: "1.0" },
    { lineWidth: -1, noRefs: true, quotingType: '"' },
  );
  return `---\n${frontmatter}---\n\n# ${name}\n\nAdd your skill instructions here.\n`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function CreateSkillDialog(props: CreateSkillDialogProps) {
  const [step, setStep] = createSignal(0);
  const [selectedTool, setSelectedTool] = createSignal<ToolConfig | null>(null);
  const [selectedKind, setSelectedKind] = createSignal<SkillKind>("skill");
  const [skillName, setSkillName] = createSignal("");
  const [nameError, setNameError] = createSignal<string | null>(null);
  const [creating, setCreating] = createSignal(false);
  const [feedback, setFeedback] = createSignal<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Reset state when dialog opens
  function handleOpen() {
    setStep(0);
    setSelectedTool(null);
    setSelectedKind("skill");
    setSkillName("");
    setNameError(null);
    setCreating(false);
    setFeedback(null);
  }

  function handleClose() {
    props.onClose();
  }

  // -- Step navigation -------------------------------------------------------

  function canAdvance(): boolean {
    if (step() === 0) return selectedTool() !== null;
    if (step() === 1) return true; // kind always has a default
    return false;
  }

  function goNext() {
    if (step() < 2 && canAdvance()) {
      setStep((s) => s + 1);
      setFeedback(null);
    }
  }

  function goBack() {
    if (step() > 0) {
      setStep((s) => s - 1);
      setFeedback(null);
    }
  }

  // -- Name validation ------------------------------------------------------

  function handleNameInput(value: string) {
    setSkillName(value);
    setFeedback(null);
    if (value.trim().length > 0) {
      setNameError(validateName(value));
    } else {
      setNameError(null);
    }
  }

  // -- Create action --------------------------------------------------------

  async function handleCreate(event: JSX.SubmitEvent) {
    event.preventDefault();

    const error = validateName(skillName());
    if (error) {
      setNameError(error);
      return;
    }

    const tool = selectedTool();
    if (!tool) return;

    const kind = selectedKind();
    const baseDir = resolveSkillDir(tool, kind);
    if (!baseDir) {
      setFeedback({
        type: "error",
        message: `No ${kind} directory configured for ${tool.name}.`,
      });
      return;
    }

    const name = skillName().trim();
    const dirPath = `${baseDir}/${name}`;
    const filePath = `${dirPath}/SKILL.md`;

    setCreating(true);
    setFeedback(null);

    try {
      await mkdir(dirPath, { recursive: true });
      const content = buildTemplate(name);
      await writeTextFile(filePath, content);

      setFeedback({ type: "success", message: `Created ${filePath}` });
      props.onCreated?.(filePath);

      // Auto-close after short delay on success
      setTimeout(() => handleClose(), 1200);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedback({
        type: "error",
        message: `Failed to create skill: ${msg}`,
      });
    } finally {
      setCreating(false);
    }
  }

  // -- Render helpers -------------------------------------------------------

  function renderStepIndicator(): JSX.Element {
    return (
      <div class="af-csd-step-indicator">
        <For each={STEP_TITLES}>
          {(_, i) => (
            <button
              type="button"
              class={`af-csd-step-dot${step() === i() ? " af-csd-step-dot--active" : ""}${step() > i() ? " af-csd-step-dot--done" : ""}`}
              onClick={() => {
                // Only allow going back to completed steps
                if (i() < step()) setStep(i());
              }}
              aria-label={`Step ${i() + 1}: ${STEP_TITLES[i()]}`}
              aria-current={step() === i() ? "step" : undefined}
            >
              <span class="af-csd-step-dot-inner" />
            </button>
          )}
        </For>
      </div>
    );
  }

  function renderStep1(): JSX.Element {
    return (
      <div class="af-csd-step-content">
        <p class="af-csd-step-hint">Select the AI tool where this skill will be used.</p>
        <div class="af-csd-tool-grid">
          <For each={props.toolConfigs}>
            {(tool) => {
              const isSelected = () => selectedTool()?.id === tool.id;
              return (
                <button
                  type="button"
                  class={`af-csd-tool-card${isSelected() ? " af-csd-tool-card--selected" : ""}`}
                  onClick={() => setSelectedTool(tool)}
                  aria-pressed={isSelected()}
                >
                  <span
                    class="af-csd-tool-color"
                    style={{ background: tool.color }}
                  />
                  <span class="af-csd-tool-icon-wrap">
                    <Wand2 size={22} style={{ color: tool.color }} />
                  </span>
                  <span class="af-csd-tool-name">{tool.name}</span>
                  <Show when={isSelected()}>
                    <span class="af-csd-tool-check">
                      <Check size={14} />
                    </span>
                  </Show>
                </button>
              );
            }}
          </For>
        </div>
      </div>
    );
  }

  function renderStep2(): JSX.Element {
    return (
      <div class="af-csd-step-content">
        <p class="af-csd-step-hint">What kind of item are you creating?</p>
        <div class="af-csd-kind-grid">
          <For each={KIND_OPTIONS}>
            {(option) => {
              const isSelected = () => selectedKind() === option.kind;
              const IconComp = option.icon;
              return (
                <button
                  type="button"
                  class={`af-csd-kind-card${isSelected() ? " af-csd-kind-card--selected" : ""}`}
                  onClick={() => setSelectedKind(option.kind)}
                  aria-pressed={isSelected()}
                >
                  <IconComp size={24} class="af-csd-kind-icon" />
                  <span class="af-csd-kind-label">{option.label}</span>
                  <span class="af-csd-kind-desc">{option.description}</span>
                  <Show when={isSelected()}>
                    <span class="af-csd-kind-check">
                      <Check size={14} />
                    </span>
                  </Show>
                </button>
              );
            }}
          </For>
        </div>
      </div>
    );
  }

  function renderStep3(): JSX.Element {
    const tool = selectedTool();
    const kind = selectedKind();
    const baseDir = tool ? resolveSkillDir(tool, kind) : null;
    const previewPath = () => {
      if (!tool || !skillName().trim()) return "&hellip;";
      const name = skillName().trim();
      return `${baseDir ?? "<unknown>"}/${name}/SKILL.md`;
    };

    return (
      <div class="af-csd-step-content">
        <form onSubmit={handleCreate} class="af-csd-form" noValidate>
          <div class="af-csd-field">
            <label for="csd-skill-name" class="af-csd-label">
              Skill Name
            </label>
            <input
              id="csd-skill-name"
              type="text"
              class={`af-csd-input${nameError() ? " af-csd-input--error" : ""}`}
              placeholder="my-awesome-skill"
              value={skillName()}
              onInput={(e) => handleNameInput(e.currentTarget.value)}
              maxLength={65}
              autoComplete="off"
              spellcheck={false}
              disabled={creating()}
              aria-invalid={!!nameError()}
              aria-describedby={
                nameError()
                  ? "csd-name-error"
                  : undefined
              }
            />
            <Show when={nameError()}>
              <p id="csd-name-error" class="af-csd-field-error" role="alert">
                {nameError()}
              </p>
            </Show>
          </div>

          <div class="af-csd-preview">
            <span class="af-csd-preview-label">File path</span>
            <code class="af-csd-preview-path">{previewPath()}</code>
          </div>

          {/* Feedback */}
          <Show when={feedback()}>
            {(fb) => (
              <div
                class={`af-csd-feedback af-csd-feedback--${fb().type}`}
                role="status"
              >
                {fb().type === "success" ? (
                  <Check size={16} />
                ) : null}
                <span>{fb().message}</span>
              </div>
            )}
          </Show>

          <button
            type="submit"
            class="af-csd-create-btn"
            disabled={creating() || !!nameError() || !skillName().trim()}
          >
            {creating() ? "Creating..." : "Create Skill"}
          </button>
        </form>
      </div>
    );
  }

  function renderFooter(): JSX.Element {
    return (
      <div class="af-csd-footer">
        <Show when={step() > 0}>
          <button
            type="button"
            class="af-csd-btn af-csd-btn--ghost"
            onClick={goBack}
          >
            <ArrowLeft size={15} />
            Back
          </button>
        </Show>
        <div class="af-csd-footer-spacer" />
        <Show when={step() < 2}>
          <button
            type="button"
            class="af-csd-btn af-csd-btn--primary"
            onClick={goNext}
            disabled={!canAdvance()}
          >
            Next
          </button>
        </Show>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Main render
  // -------------------------------------------------------------------------

  return (
    <Dialog
      open={props.open}
      onClose={handleClose}
      title="Create New Skill"
      description="Follow the steps below to create a new AI skill file."
    >
      <div class="af-csd" onMouseEnter={() => { /* reactivity trigger */ }}>
        {renderStepIndicator()}

        <Show when={step() === 0}>{renderStep1()}</Show>
        <Show when={step() === 1}>{renderStep2()}</Show>
        <Show when={step() === 2}>{renderStep3()}</Show>

        {renderFooter()}
      </div>
    </Dialog>
  );
}
