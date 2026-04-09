import { fireEvent, render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "../../src/components/ui/Dialog";

describe("Dialog", () => {
  it("focuses the first interactive element and closes on Escape", async () => {
    const onClose = vi.fn();

    const { getByRole } = render(() => (
      <Dialog open title="Remove skill" onClose={onClose}>
        <button type="button">Cancel</button>
        <button type="button">Confirm</button>
      </Dialog>
    ));

    const dialog = getByRole("dialog", { name: "Remove skill" });
    const cancelButton = getByRole("button", { name: "Cancel" });

    expect(document.activeElement).toBe(cancelButton);

    await fireEvent.keyDown(dialog, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
