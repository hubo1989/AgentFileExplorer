import {
	EditorView,
	lineNumbers,
	highlightActiveLineGutter,
	highlightActiveLine,
	drawSelection,
	highlightSpecialChars,
	keymap,
} from "@codemirror/view";
import { EditorState } from "@codemirror/state";
import {
	indentOnInput,
	bracketMatching,
	foldGutter,
	foldKeymap,
	syntaxHighlighting,
} from "@codemirror/language";
import { history, defaultKeymap, historyKeymap, indentWithTab } from "@codemirror/commands";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { searchKeymap } from "@codemirror/search";
import { lintGutter, lintKeymap } from "@codemirror/lint";
import { markdown } from "@codemirror/lang-markdown";
import { editorTheme, editorHighlightStyle } from "./theme";
import { frontmatterLinter } from "./frontmatter-lint";
import { frontmatterFoldService } from "./frontmatter-fold";

export interface SkillEditorConfig {
	doc: string;
	parent: HTMLElement;
	onSave: (content: string) => void;
	onChange?: (content: string) => void;
	readOnly?: boolean;
	dark?: boolean;
}

export function createSkillEditor(config: SkillEditorConfig): EditorView {
	const { doc, parent, onSave, onChange, readOnly = false, dark = false } = config;

	const extensions = [
		editorTheme,
		lineNumbers(),
		highlightActiveLineGutter(),
		highlightActiveLine(),
		highlightSpecialChars(),
		history(),
		foldGutter(),
		drawSelection(),
		indentOnInput(),
		bracketMatching(),
		closeBrackets(),
		syntaxHighlighting(editorHighlightStyle),
		EditorView.darkTheme.of(dark),
		frontmatterLinter,
		frontmatterFoldService,
		lintGutter(),
		EditorView.lineWrapping,
		EditorState.readOnly.of(readOnly),
		keymap.of([
			{
				key: "Mod-s",
				run: (view) => {
					onSave(view.state.doc.toString());
					return true;
				},
			},
			indentWithTab,
			...closeBracketsKeymap,
			...defaultKeymap,
			...historyKeymap,
			...foldKeymap,
			...searchKeymap,
			...lintKeymap,
		]),
		markdown(),
	];

	if (onChange) {
		extensions.push(EditorView.updateListener.of((update) => {
			if (update.docChanged) {
				onChange(update.state.doc.toString());
			}
		}));
	}

	return new EditorView({
		state: EditorState.create({ doc, extensions }),
		parent,
	});
}
