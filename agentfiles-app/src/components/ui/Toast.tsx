import { For, createEffect, onCleanup } from "solid-js";

export interface ToastMessage {
  id: string;
  tone: "info" | "success" | "error";
  title?: string;
  description: string;
  durationMs?: number;
}

interface ToastRegionProps {
  onDismiss: (id: string) => void;
  toasts: ToastMessage[];
}

const DEFAULT_DURATION_MS = 3000;

export function ToastRegion(props: ToastRegionProps) {
  const timers = new Map<string, number>();

  createEffect(() => {
    const activeIds = new Set(props.toasts.map((toast) => toast.id));

    for (const toast of props.toasts) {
      if (timers.has(toast.id)) {
        continue;
      }

      const timeout = window.setTimeout(() => {
        timers.delete(toast.id);
        props.onDismiss(toast.id);
      }, toast.durationMs ?? DEFAULT_DURATION_MS);

      timers.set(toast.id, timeout);
    }

    for (const [id, timeout] of timers.entries()) {
      if (activeIds.has(id)) {
        continue;
      }

      window.clearTimeout(timeout);
      timers.delete(id);
    }
  });

  onCleanup(() => {
    for (const timeout of timers.values()) {
      window.clearTimeout(timeout);
    }
    timers.clear();
  });

  return (
    <div class="af-toast-region" aria-atomic="false">
      <For each={props.toasts}>
        {(toast) => (
          <section
            class={`af-toast af-toast-${toast.tone}`}
            role="status"
            aria-live="polite"
          >
            {toast.title ? <strong>{toast.title}</strong> : null}
            <p>{toast.description}</p>
          </section>
        )}
      </For>
    </div>
  );
}
