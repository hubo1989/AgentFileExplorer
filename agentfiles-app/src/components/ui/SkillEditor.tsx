import { onMount, onCleanup } from "solid-js";
import { createSkillEditor } from "../../lib/editor/editor-factory";

interface SkillEditorProps {
  initialContent: string;
  onSave: (content: string) => void;
  onChange?: (content: string) => void;
  readOnly?: boolean;
  dark?: boolean;
}

export function SkillEditor(props: SkillEditorProps) {
  let containerRef!: HTMLDivElement;

  onMount(() => {
    const view = createSkillEditor({
      doc: props.initialContent,
      parent: containerRef,
      onSave: props.onSave,
      onChange: props.onChange,
      readOnly: props.readOnly,
      dark: props.dark,
    });

    onCleanup(() => {
      view.destroy();
    });
  });

  return <div ref={containerRef} class="af-cm-editor" />;
}
