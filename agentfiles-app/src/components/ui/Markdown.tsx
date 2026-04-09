import { createEffect, createSignal } from "solid-js";
import { renderMarkdownHtml } from "./markdownRenderer";

interface MarkdownProps {
  class?: string;
  content: string;
}

export function Markdown(props: MarkdownProps) {
  const [html, setHtml] = createSignal("");

  createEffect(() => {
    let cancelled = false;

    void renderMarkdownHtml(props.content)
      .then((nextHtml) => {
        if (!cancelled) {
          setHtml(nextHtml);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHtml("");
        }
      });

    return () => {
      cancelled = true;
    };
  });

  return (
    <article
      class={["af-markdown", props.class].filter(Boolean).join(" ")}
      innerHTML={html()}
    />
  );
}
