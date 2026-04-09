import { render } from "@solidjs/testing-library";
import { describe, expect, it } from "vitest";
import { Icon } from "../../src/components/ui/Icon";

describe("Icon", () => {
  it("renders mapped lucide icons with an accessible label", () => {
    const { getByLabelText } = render(() => (
      <Icon name="download" label="download count" />
    ));

    expect(getByLabelText("download count")).toBeInTheDocument();
  });

  it("renders custom tool icons through the shared svg registry", () => {
    const { container } = render(() => <Icon toolId="codex" />);

    expect(container.querySelector("svg")).toBeInTheDocument();
    expect(container.querySelector(".af-tool-icon")).toBeInTheDocument();
  });
});
