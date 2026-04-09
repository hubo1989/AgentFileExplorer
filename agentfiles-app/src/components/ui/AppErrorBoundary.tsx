import { createEffect, ErrorBoundary, type JSX } from "solid-js";
import { logAppError } from "../../lib/logger";
import { UI_STRINGS } from "../../lib/strings";

interface AppErrorFallbackProps {
  error: unknown;
  onReset?: () => void;
  reset: () => void;
}

function AppErrorFallback(props: AppErrorFallbackProps) {
  createEffect(() => {
    void logAppError(props.error, { area: "render" });
  });

  return (
    <section class="af-error-boundary" role="alert">
      <p class="af-view-eyebrow">Recovery</p>
      <h2>{UI_STRINGS.errors.boundaryTitle}</h2>
      <p>{UI_STRINGS.errors.boundaryDescription}</p>
      <button
        type="button"
        onClick={() => {
          props.onReset?.();
          props.reset();
        }}
      >
        {UI_STRINGS.errors.retry}
      </button>
    </section>
  );
}

interface AppErrorBoundaryProps {
  children: JSX.Element;
  onReset?: () => void;
}

export function AppErrorBoundary(props: AppErrorBoundaryProps) {
  return (
    <ErrorBoundary
      fallback={(error, reset) => (
        <AppErrorFallback error={error} onReset={props.onReset} reset={reset} />
      )}
    >
      {props.children}
    </ErrorBoundary>
  );
}
