import { render } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";
import { FormRow } from "../../src/components/ui/FormRow";

describe("FormRow", () => {
  it("wires label, description, and error message semantics to the input control", () => {
    const { getByLabelText, getByText } = render(() => (
      <FormRow
        inputId="watch-enabled"
        label="File watching"
        description="Automatically detect changes"
        errorMessage="Debounce must be at least 100ms"
      >
        <input id="watch-enabled" type="checkbox" />
      </FormRow>
    ));

    const input = getByLabelText("File watching");
    const description = getByText("Automatically detect changes");
    const error = getByText("Debounce must be at least 100ms");

    expect(input).toHaveAttribute(
      "aria-describedby",
      `${description.id} ${error.id}`,
    );
  });
});
