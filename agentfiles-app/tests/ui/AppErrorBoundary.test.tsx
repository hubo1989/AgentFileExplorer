import { fireEvent, render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { AppErrorBoundary } from "../../src/components/ui/AppErrorBoundary";
import { logAppError } from "../../src/lib/logger";

vi.mock("../../src/lib/logger", () => ({
  logAppError: vi.fn(async () => null),
}));

function ThrowingPanel() {
  throw new Error("kaboom");
}

describe("AppErrorBoundary", () => {
  it("renders a fallback, logs the error, and lets the user retry", async () => {
    const onReset = vi.fn();
    const { getByRole, getByText } = render(() => (
      <AppErrorBoundary onReset={onReset}>
        <ThrowingPanel />
      </AppErrorBoundary>
    ));

    expect(getByText("The UI hit an unexpected error.")).toBeInTheDocument();
    expect(logAppError).toHaveBeenCalled();

    await fireEvent.click(getByRole("button", { name: "Try again" }));
    expect(onReset).toHaveBeenCalled();
  });
});
