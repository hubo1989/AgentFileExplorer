import { describe, expect, it, vi } from "vitest";
import {
  createLazyMarkdownHighlighter,
  renderMarkdownHtml,
} from "../../src/components/ui/markdownRenderer";

describe("renderMarkdownHtml", () => {
  it("sanitizes unsafe html and preserves highlighted code output", async () => {
    const highlightCode = vi.fn(async (code: string, language: string) => {
      return `<pre data-language="${language}"><code>${code}</code></pre>`;
    });

    const html = await renderMarkdownHtml(
      [
        "# Skill",
        "",
        '<img src="x" onerror="alert(1)" />',
        "",
        "```ts",
        "const value = 42;",
        "```",
      ].join("\n"),
      { highlightCode },
    );

    expect(html).toContain("<h1>Skill</h1>");
    expect(html).toContain('data-language="ts"');
    expect(html).not.toContain("onerror=");
    expect(highlightCode).toHaveBeenCalledWith("const value = 42;", "ts");
  });

  it("does not load the highlighter path when markdown has no fenced code blocks", async () => {
    const loadHighlightCode = vi.fn(async () => {
      return vi.fn(async () => "<pre><code>unused</code></pre>");
    });

    const html = await renderMarkdownHtml("# Plain markdown", {
      loadHighlightCode,
    });

    expect(html).toContain("<h1>Plain markdown</h1>");
    expect(loadHighlightCode).not.toHaveBeenCalled();
  });

  it("lazy-loads and caches the highlighter theme/language modules", async () => {
    const loadTheme = vi.fn(async () => ({ name: "github-dark-default" }));
    const loadLanguage = vi.fn(async () => ({ name: "typescript" }));
    const highlighter = {
      loadTheme: vi.fn(async () => undefined),
      loadLanguage: vi.fn(async () => undefined),
      codeToHtml: vi.fn(() => "<pre data-theme=\"github-dark-default\"></pre>"),
    };
    const createHighlighter = vi.fn(async () => highlighter);
    const highlightCode = createLazyMarkdownHighlighter({
      createHighlighter,
      loadLanguage,
      loadTheme,
    });

    await highlightCode("const alpha = 1;", "ts");
    await highlightCode("const beta = 2;", "typescript");

    expect(createHighlighter).toHaveBeenCalledTimes(1);
    expect(loadTheme).toHaveBeenCalledTimes(1);
    expect(loadLanguage).toHaveBeenCalledTimes(1);
    expect(highlighter.loadTheme).toHaveBeenCalledTimes(1);
    expect(highlighter.loadLanguage).toHaveBeenCalledTimes(1);
    expect(highlighter.codeToHtml).toHaveBeenCalledTimes(2);
  });
});
