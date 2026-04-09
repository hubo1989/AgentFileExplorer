# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Agentfiles is an **Obsidian desktop plugin** (ID: `agentfiles`, v0.3.0) that discovers, organizes, and edits AI agent skills/commands/agents across 13+ coding assistants (Claude Code, Cursor, Codex, Windsurf, Copilot, Amp, OpenCode, etc.). Desktop-only because it reads filesystem paths outside the vault.

## Commands

- `pnpm dev` — esbuild in watch mode (inline sourcemaps, unminified)
- `pnpm build` — production build (minified, no sourcemaps)
- `pnpm lint` — eslint on `src/`
- No test runner configured

Package manager: **pnpm** (`pnpm-lock.yaml` present).

## Build System

esbuild bundles `src/main.ts` → `main.js` (CJS format). Externalizes `obsidian`, `electron`, and all `@codemirror/*`/`@lezer/*` packages. Config in `esbuild.config.mjs`. TypeScript strict null checks enabled, target ES2022.

## Architecture

### Core Data Flow

1. **Plugin loads** (`main.ts`): registers `AgentfilesView`, ribbon icon, settings tab
2. **Scanner** (`scanner.ts`): iterates `TOOL_CONFIGS` (12 tools), detects installed tools, reads their skill/command/agent directories. Three scan patterns: `directory-with-skillmd`, `flat-md`, `mdc`
3. **Store** (`store.ts`): `SkillStore extends Events` — single source of truth. Holds `Map<string, SkillItem>`, exposes computed `filteredItems` based on active filter + search query. Emits `"updated"` events
4. **Watcher** (`watcher.ts`): `fs.watch` with debouncing on all skill directories, triggers `store.refresh()` on change
5. **Views**: subscribe to `store.on("updated")`, re-render on change

### State Management

`SkillStore` extends Obsidian's `Events` emitter. Settings are managed by Obsidian's `loadData()`/`saveData()` (stored as `data.json`). Favorites and collections live in settings, not the store. Views subscribe/unsubscribe via `store.on()`/`store.offref()`.

### UI Pattern

All views use Obsidian's **imperative DOM API** (`createDiv`, `createEl`, `createSpan`) — no JSX, no virtual DOM. Each panel has a `render()` method that calls `containerEl.empty()` and rebuilds. The main view (`main-view.ts`) manages three layout modes: browse (sidebar + list + detail), dashboard, and marketplace.

### Key Modules

| File | Role |
|---|---|
| `src/main.ts` | Plugin entry, lifecycle |
| `src/types.ts` | All interfaces, types, `DEFAULT_SETTINGS` |
| `src/scanner.ts` | Filesystem scanning engine with deduplication |
| `src/store.ts` | Reactive state store (`SkillStore extends Events`) |
| `src/tool-configs.ts` | 12 tool definitions with `isInstalled()` detection |
| `src/settings.ts` | Obsidian settings UI tab |
| `src/watcher.ts` | File watcher with debounce |
| `src/skillkit.ts` | External CLI integration (`@crafter/skillkit`) for analytics |
| `src/marketplace.ts` | skills.sh API + GitHub content fetching |
| `src/views/main-view.ts` | Root 3-panel layout with view toggling |
| `src/views/sidebar.ts` | Navigation filters (library, types, tools, projects) |
| `src/views/list.ts` | Skill card list with search/filter/sort |
| `src/views/detail.ts` | Preview/editor with metadata, warnings, traces |
| `src/views/dashboard.ts` | Analytics dashboard (burn rate, context tax) |
| `src/views/marketplace-view.ts` | Search/browse/install from skills.sh |

### Scanning Details

- Skill IDs: SHA-256 hash of resolved real path, truncated to 12 hex chars (symlinks resolved via `realpathSync`)
- Deduplication is name-based across tools
- Project scanning walks home directory (skipping `node_modules`, `.Trash`, etc.)
- Three scan patterns handle different AI tool directory layouts

### External Integrations

- **skillkit** (`@crafter/skillkit`): optional CLI for usage analytics, conflict detection, health warnings. Found via filesystem path search, called with `execSync`. Dashboard data cached at `~/.skillkit/dashboard-cache.json`
- **skills.sh marketplace**: HTTP via Obsidian's `requestUrl`. Skill content fetched from GitHub raw URLs. Install/remove via `npx`/`bunx skills add/remove`
- **Package runner**: prefers `bunx` if bun is installed, falls back to `npx`

### Styling

Single `styles.css` file (~33KB). No CSS preprocessors or CSS-in-JS.
