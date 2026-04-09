import { EditorView } from "@codemirror/view";
import { HighlightStyle } from "@codemirror/language";
import { tags } from "@lezer/highlight";

/**
 * CodeMirror 6 theme using CSS custom properties.
 * Define these variables in your global CSS (e.g. App.css) to control colors.
 * Defaults below match a neutral light palette; override for dark mode.
 */
export const editorHighlightStyle = HighlightStyle.define([
	{ tag: tags.heading1, fontWeight: "700", fontSize: "1.4em" },
	{ tag: tags.heading2, fontWeight: "700", fontSize: "1.2em" },
	{ tag: tags.heading3, fontWeight: "700", fontSize: "1.1em" },
	{ tag: [tags.heading4, tags.heading5, tags.heading6], fontWeight: "700" },
	{ tag: tags.strong, fontWeight: "700" },
	{ tag: tags.emphasis, fontStyle: "italic" },
	{ tag: tags.strikethrough, textDecoration: "line-through" },
	{ tag: tags.keyword, color: "var(--editor-color-keyword, #7c3aed)" },
	{ tag: [tags.atom, tags.bool], color: "var(--editor-color-atom, #ea580c)" },
	{ tag: tags.number, color: "var(--editor-color-number, #ea580c)" },
	{ tag: tags.string, color: "var(--editor-color-string, #16a34a)" },
	{ tag: tags.variableName, color: "var(--editor-color-variable, #1f2937)" },
	{ tag: [tags.processingInstruction, tags.inserted], color: "var(--editor-color-inserted, #16a34a)" },
	{ tag: [tags.deleted], color: "var(--editor-color-deleted, #dc2626)" },
	{ tag: tags.comment, color: "var(--editor-color-comment, #9ca3af)", fontStyle: "italic" },
	{ tag: tags.meta, color: "var(--editor-color-meta, #9ca3af)" },
	{ tag: tags.link, color: "var(--editor-color-link, #6366f1)", textDecoration: "underline" },
	{ tag: tags.url, color: "var(--editor-color-link, #6366f1)" },
	{ tag: tags.monospace, fontFamily: "var(--editor-font-mono, 'JetBrains Mono', 'Fira Code', 'Menlo', monospace)" },
	{ tag: [tags.contentSeparator], color: "var(--editor-color-comment, #9ca3af)" },
	{ tag: [tags.definition(tags.variableName)], color: "var(--editor-color-definition, #0891b2)" },
	{ tag: [tags.typeName], color: "var(--editor-color-type, #ca8a04)" },
	{ tag: [tags.function(tags.variableName)], color: "var(--editor-color-function, #2563eb)" },
]);

export const editorTheme = EditorView.theme({
	"&": {
		backgroundColor: "var(--editor-bg, #ffffff)",
		color: "var(--editor-text, #1f2937)",
		fontFamily: "var(--editor-font-mono, 'JetBrains Mono', 'Fira Code', 'Menlo', monospace)",
		fontSize: "var(--editor-font-size, 13px)",
		height: "100%",
	},
	".cm-scroller": {
		overflow: "auto",
		lineHeight: "1.6",
	},
	".cm-gutters": {
		backgroundColor: "var(--editor-gutter-bg, #f9fafb)",
		color: "var(--editor-gutter-text, #9ca3af)",
		border: "none",
		paddingLeft: "4px",
	},
	".cm-activeLineGutter": {
		backgroundColor: "var(--editor-active-line-bg, #f3f4f6)",
		color: "var(--editor-text-muted, #6b7280)",
	},
	".cm-activeLine": {
		backgroundColor: "var(--editor-active-line-bg, #f3f4f6)",
	},
	"&.cm-focused .cm-cursor": {
		borderLeftColor: "var(--editor-cursor, #6366f1)",
	},
	"&.cm-focused .cm-selectionBackground, .cm-selectionBackground": {
		backgroundColor: "var(--editor-selection, rgba(99, 102, 241, 0.2))",
	},
	".cm-foldGutter .cm-gutterElement": {
		color: "var(--editor-gutter-text, #9ca3af)",
		cursor: "pointer",
	},
	".cm-foldPlaceholder": {
		backgroundColor: "var(--editor-active-line-bg, #f3f4f6)",
		color: "var(--editor-text-muted, #6b7280)",
		border: "none",
		padding: "0 4px",
		borderRadius: "var(--editor-radius, 4px)",
	},
	".cm-tooltip": {
		backgroundColor: "var(--editor-tooltip-bg, #f9fafb)",
		color: "var(--editor-text, #1f2937)",
		border: "1px solid var(--editor-border, #e5e7eb)",
		borderRadius: "var(--editor-radius, 4px)",
	},
	".cm-tooltip-lint": {
		backgroundColor: "var(--editor-tooltip-bg, #f9fafb)",
	},
	".cm-lintRange-warning": {
		backgroundImage: "none",
		textDecoration: "underline wavy var(--editor-warning, #f59e0b)",
		textUnderlineOffset: "3px",
	},
	".cm-lintRange-info": {
		backgroundImage: "none",
		textDecoration: "underline wavy var(--editor-gutter-text, #9ca3af)",
		textUnderlineOffset: "3px",
	},
	".cm-lint-marker-warning::after": {
		content: '"⚠"',
	},
});
