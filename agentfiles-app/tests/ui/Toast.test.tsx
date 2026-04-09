import { render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { ToastRegion, type ToastMessage } from "../../src/components/ui/Toast";

describe("ToastRegion", () => {
  it("announces toast messages and dismisses them after the configured duration", async () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    const toasts: ToastMessage[] = [
      {
        id: "saved",
        tone: "success",
        title: "Saved",
        description: "Skill metadata updated",
        durationMs: 1200,
      },
    ];

    const { getByRole, getByText } = render(() => (
      <ToastRegion toasts={toasts} onDismiss={onDismiss} />
    ));

    expect(getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(getByText("Skill metadata updated")).toBeInTheDocument();

    await vi.advanceTimersByTimeAsync(1200);

    expect(onDismiss).toHaveBeenCalledWith("saved");
    vi.useRealTimers();
  });
});
