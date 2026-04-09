import { createEffect, createUniqueId, onCleanup, Show } from "solid-js";

interface DialogProps {
  children: unknown;
  description?: string;
  onClose: () => void;
  open: boolean;
  title: string;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      [
        "a[href]",
        "button:not([disabled])",
        "input:not([disabled])",
        "select:not([disabled])",
        "textarea:not([disabled])",
        "[tabindex]:not([tabindex='-1'])",
      ].join(","),
    ),
  ).filter((element) => !element.hasAttribute("hidden"));
}

export function Dialog(props: DialogProps) {
  const titleId = createUniqueId();
  const descriptionId = createUniqueId();
  let panelRef: HTMLDivElement | undefined;

  createEffect(() => {
    if (!props.open || !panelRef) {
      return;
    }

    const previousActiveElement =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const focusables = getFocusableElements(panelRef);
    (focusables[0] ?? panelRef).focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!panelRef) {
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        props.onClose();
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const dialogFocusables = getFocusableElements(panelRef);
      if (dialogFocusables.length === 0) {
        event.preventDefault();
        panelRef.focus();
        return;
      }

      const firstElement = dialogFocusables[0];
      const lastElement = dialogFocusables[dialogFocusables.length - 1];

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    onCleanup(() => {
      document.removeEventListener("keydown", handleKeyDown);
      previousActiveElement?.focus();
    });
  });

  return (
    <Show when={props.open}>
      <div class="af-dialog-backdrop" onClick={() => props.onClose()}>
        <div
          ref={panelRef}
          class="af-dialog-panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={props.description ? descriptionId : undefined}
          tabindex="-1"
          onClick={(event) => event.stopPropagation()}
        >
          <header class="af-dialog-header">
            <h2 id={titleId}>{props.title}</h2>
            {props.description ? (
              <p id={descriptionId}>{props.description}</p>
            ) : null}
          </header>
          <div class="af-dialog-content">{props.children}</div>
        </div>
      </div>
    </Show>
  );
}
