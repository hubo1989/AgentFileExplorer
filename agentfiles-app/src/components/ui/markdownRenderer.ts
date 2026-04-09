import DOMPurify from "dompurify";
import { marked } from "marked";

export type HighlightCodeFn = (
  code: string,
  language: string,
) => Promise<string>;

export interface MarkdownRendererOptions {
  highlightCode?: HighlightCodeFn;
  loadHighlightCode?: () => Promise<HighlightCodeFn>;
}

const MARKDOWN_THEME = "github-dark-default";
const FALLBACK_LANGUAGE = "text";
const CODE_FENCE_PATTERN = /```([\w-]*)\n([\s\S]*?)```/g;

const LANGUAGE_LOADERS = {
  bash: () => import("shiki/langs/bash").then((module) => module.default),
  javascript: () =>
    import("shiki/langs/javascript").then((module) => module.default),
  json: () => import("shiki/langs/json").then((module) => module.default),
  jsx: () => import("shiki/langs/jsx").then((module) => module.default),
  markdown: () =>
    import("shiki/langs/markdown").then((module) => module.default),
  python: () => import("shiki/langs/python").then((module) => module.default),
  rust: () => import("shiki/langs/rust").then((module) => module.default),
  shellscript: () =>
    import("shiki/langs/shellscript").then((module) => module.default),
  toml: () => import("shiki/langs/toml").then((module) => module.default),
  tsx: () => import("shiki/langs/tsx").then((module) => module.default),
  typescript: () =>
    import("shiki/langs/typescript").then((module) => module.default),
  yaml: () => import("shiki/langs/yaml").then((module) => module.default),
  zsh: () => import("shiki/langs/zsh").then((module) => module.default),
} as const;

const LANGUAGE_ALIASES: Record<string, SupportedLanguage | typeof FALLBACK_LANGUAGE> = {
  bash: "bash",
  js: "javascript",
  jsx: "jsx",
  json: "json",
  json5: "json",
  jsonc: "json",
  markdown: "markdown",
  md: "markdown",
  plain: FALLBACK_LANGUAGE,
  py: "python",
  python: "python",
  rs: "rust",
  rust: "rust",
  sh: "shellscript",
  shell: "shellscript",
  shellscript: "shellscript",
  text: FALLBACK_LANGUAGE,
  toml: "toml",
  ts: "typescript",
  tsx: "tsx",
  typescript: "typescript",
  yml: "yaml",
  yaml: "yaml",
  zsh: "zsh",
};

type SupportedLanguage = keyof typeof LANGUAGE_LOADERS;
type SupportedTheme = typeof MARKDOWN_THEME;

interface HighlighterLike {
  codeToHtml: (
    code: string,
    options: { lang: string; theme: string },
  ) => string;
  loadLanguage: (...languages: unknown[]) => Promise<void>;
  loadTheme: (...themes: unknown[]) => Promise<void>;
}

interface LazyMarkdownHighlighterDependencies {
  createHighlighter?: () => Promise<HighlighterLike>;
  loadLanguage?: (language: SupportedLanguage) => Promise<unknown>;
  loadTheme?: (theme: SupportedTheme) => Promise<unknown>;
}

function resolveLanguage(
  language: string,
): SupportedLanguage | typeof FALLBACK_LANGUAGE {
  const normalized = language.trim().toLowerCase();
  if (!normalized) {
    return FALLBACK_LANGUAGE;
  }

  return LANGUAGE_ALIASES[normalized] ?? FALLBACK_LANGUAGE;
}

async function defaultCreateHighlighter(): Promise<HighlighterLike> {
  const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] =
    await Promise.all([
      import("shiki/core"),
      import("shiki/engine/javascript"),
    ]);

  return createHighlighterCore({
    engine: createJavaScriptRegexEngine(),
    langs: [],
    themes: [],
    warnings: false,
  });
}

async function defaultLoadTheme(_theme: SupportedTheme): Promise<unknown> {
  return import("shiki/themes/github-dark-default").then(
    (module) => module.default,
  );
}

async function defaultLoadLanguage(language: SupportedLanguage): Promise<unknown> {
  return LANGUAGE_LOADERS[language]();
}

export function createLazyMarkdownHighlighter(
  dependencies: LazyMarkdownHighlighterDependencies = {},
): HighlightCodeFn {
  const createHighlighter =
    dependencies.createHighlighter ?? defaultCreateHighlighter;
  const loadThemeModule = dependencies.loadTheme ?? defaultLoadTheme;
  const loadLanguageModule = dependencies.loadLanguage ?? defaultLoadLanguage;

  let highlighterPromise: Promise<HighlighterLike> | null = null;
  const loadedThemes = new Set<SupportedTheme>();
  const loadedLanguages = new Set<SupportedLanguage>();
  const pendingThemes = new Map<SupportedTheme, Promise<void>>();
  const pendingLanguages = new Map<SupportedLanguage, Promise<void>>();

  async function getHighlighter(): Promise<HighlighterLike> {
    if (!highlighterPromise) {
      highlighterPromise = createHighlighter();
    }

    return highlighterPromise;
  }

  async function ensureTheme(
    highlighter: HighlighterLike,
    theme: SupportedTheme,
  ): Promise<void> {
    if (loadedThemes.has(theme)) {
      return;
    }

    const pendingTheme = pendingThemes.get(theme);
    if (pendingTheme) {
      await pendingTheme;
      return;
    }

    const nextPendingTheme = (async () => {
      try {
        const themeModule = await loadThemeModule(theme);
        await highlighter.loadTheme(themeModule);
        loadedThemes.add(theme);
      } finally {
        pendingThemes.delete(theme);
      }
    })();

    pendingThemes.set(theme, nextPendingTheme);
    await nextPendingTheme;
  }

  async function ensureLanguage(
    highlighter: HighlighterLike,
    language: SupportedLanguage,
  ): Promise<void> {
    if (loadedLanguages.has(language)) {
      return;
    }

    const pendingLanguage = pendingLanguages.get(language);
    if (pendingLanguage) {
      await pendingLanguage;
      return;
    }

    const nextPendingLanguage = (async () => {
      try {
        const languageModule = await loadLanguageModule(language);
        await highlighter.loadLanguage(languageModule);
        loadedLanguages.add(language);
      } finally {
        pendingLanguages.delete(language);
      }
    })();

    pendingLanguages.set(language, nextPendingLanguage);
    await nextPendingLanguage;
  }

  return async (code, language) => {
    const highlighter = await getHighlighter();
    const resolvedLanguage = resolveLanguage(language);

    await ensureTheme(highlighter, MARKDOWN_THEME);
    if (resolvedLanguage !== FALLBACK_LANGUAGE) {
      await ensureLanguage(highlighter, resolvedLanguage);
    }

    return highlighter.codeToHtml(code, {
      lang: resolvedLanguage,
      theme: MARKDOWN_THEME,
    });
  };
}

const defaultLazyMarkdownHighlighter = createLazyMarkdownHighlighter();

async function defaultLoadHighlightCode(): Promise<HighlightCodeFn> {
  return defaultLazyMarkdownHighlighter;
}

async function replaceAsync(
  value: string,
  pattern: RegExp,
  replacer: (...matches: string[]) => Promise<string>,
): Promise<string> {
  const matches = Array.from(value.matchAll(pattern));
  const replacements = await Promise.all(
    matches.map((match) => replacer(...match)),
  );

  let result = value;
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const match = matches[index];
    result =
      result.slice(0, match.index) +
      replacements[index] +
      result.slice((match.index ?? 0) + match[0].length);
  }

  return result;
}

export async function renderMarkdownHtml(
  markdown: string,
  options: MarkdownRendererOptions = {},
): Promise<string> {
  const hasCodeFence = CODE_FENCE_PATTERN.test(markdown);
  CODE_FENCE_PATTERN.lastIndex = 0;

  const highlightCode = options.highlightCode
    ?? (hasCodeFence
      ? await (options.loadHighlightCode ?? defaultLoadHighlightCode)()
      : null);
  const renderedCodeBlocks: string[] = [];
  const placeholderMarkdown = await replaceAsync(
    markdown,
    CODE_FENCE_PATTERN,
    async (_match, language, code) => {
      if (!highlightCode) {
        return _match;
      }

      const placeholder = `AF_CODE_BLOCK_${renderedCodeBlocks.length}`;
      renderedCodeBlocks.push(
        await highlightCode(code.replace(/\n$/, ""), language || FALLBACK_LANGUAGE),
      );
      return placeholder;
    },
  );

  let html = marked.parse(placeholderMarkdown, {
    breaks: true,
    gfm: true,
  }) as string;

  renderedCodeBlocks.forEach((renderedBlock, index) => {
    const placeholder = `AF_CODE_BLOCK_${index}`;
    html = html
      .replaceAll(`<p>${placeholder}</p>`, renderedBlock)
      .replaceAll(placeholder, renderedBlock);
  });

  return DOMPurify.sanitize(html);
}
