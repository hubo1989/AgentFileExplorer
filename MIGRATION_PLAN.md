# AgentFiles: Obsidian Plugin → Tauri Desktop App 迁移计划

## 概述

将 AgentFiles 从 Obsidian 插件改造为基于 Tauri 2.0 的独立桌面应用。项目共 19 个 TS 文件（~3800 行），其中仅 3 个文件可直接复用，5 个需轻量改造，11 个需重写。

**关键认知修正**：Tauri 的 WebView 不是 Node.js 运行时。原计划声称 6 个文件"直接复用"是错误的——`watcher.ts`（`fs.watch`）、`skillkit.ts`（`execSync`）、`scanner.ts`（`fs.*Sync`）都依赖 Node.js API，在浏览器 WebView 中不可用。真正无需修改的只有 `types.ts`、`tool-icons.ts`（DOM API）和 `sparkline.ts`（DOM API）。

## 技术选型

| 层级 | 选型 | 理由 |
|------|------|------|
| 桌面框架 | **Tauri 2.0** | 打包 ~10MB（vs Electron ~150MB），系统 WebView，内存占用低，文件系统权限模型安全 |
| UI 框架 | **Solid.js** | 体积小（~7KB）、无虚拟 DOM、和当前 imperative DOM 风格最接近，学习成本低 |
| 样式 | **Tailwind CSS** | 当前 33KB styles.css 可逐步迁移，初期可保留原 CSS |
| 构建 | **Vite** | Tauri 官方推荐，HMR 快，Solid.js 支持好 |
| 状态管理 | **Zustand** | 轻量，API 简洁，替代 Obsidian Events emitter |
| 路由 | **@solidjs/router** | 多视图切换（browse/dashboard/marketplace） |

## 执行前补充约束

这些不是推翻计划的 blocker，但必须在实施时按下面口径执行，否则 Phase 0/1 很容易返工：

1. **Solid 状态层不能直接照抄 React 风格的 Zustand 示例。**
   文中的 `create<SkillStore>()` 是 React hook 写法，不适合 Solid 组件树直接消费。落地时应在 `zustand/vanilla` + 自定义订阅桥接，与 Solid 原生 store/signal 方案之间二选一，再进入 Phase 1。

2. **Tauri 2 权限必须按 capability 文件设计，不用文中简化 JSON 直接代替正式配置。**
   `fs`、`shell`、`store`、`dialog`、`opener` 等权限都需要在 `src-tauri/capabilities/*.json` 明确声明，并绑定到主窗口。

3. **CLI 执行能力要先设计 allowlist。**
   `skillkit`、`npx`、`bunx`、可能的 `node`/`npm` 都属于 Tauri shell 权限范围；如果不先确定允许哪些二进制和参数模式，`Command.create()` 到 Phase 1 会直接卡住。

4. **文件管理器 reveal 功能走 opener，不走 shell 变体。**
   “打开外链”可继续用 opener/shell 的 open 能力，但 “在 Finder/Explorer 中定位文件” 应优先采用 Tauri opener 的 `revealItemInDir()` 等正式 API，而不是假设 `open(..., --reveal)` 跨平台可用。

5. **数据迁移必须保留现有 ID 生成语义。**
   当前 `SkillItem.id` 基于 `realpathSync(filePath)` 的 SHA-256 截断值生成；Rust/JS 新实现必须保持相同的 canonical path + hash 逻辑，否则 favorites / collections 迁移会失效。

6. **仓库形态默认按“现有插件继续保留，桌面端在子目录并行开发”执行。**
   在没有进一步决策前，Phase 0 先在仓库内新增独立桌面应用目录，避免直接破坏现有 Obsidian 插件打包链路。

## Obsidian API 替换映射

### 框架级 API

| Obsidian API | 替换方案 | 涉及文件 | 调用数 | 难度 |
|---|---|---|---|---|
| `Plugin`（onload/onunload/registerView/addRibbonIcon/addCommand/addSettingTab） | Tauri 入口 + JS init | main.ts | 15 | 高 |
| `FileSystemAdapter`（getBasePath） | `@tauri-apps/plugin-fs` 或 `path.homeDir()` | main.ts | 3 | 低 |
| `loadData/saveData` | `@tauri-apps/plugin-store` | main.ts | 4 | 低 |
| `ItemView` + `WorkspaceLeaf` | Solid.js 路由页面 | main-view.ts | 11 | 高 |
| `PluginSettingTab` | 设置页面组件 | settings.ts | 5 | 中 |
| `Component`（生命周期） | Solid.js 生命周期 | marketplace-view.ts | 2 | 低 |

### 数据层 API

| Obsidian API | 替换方案 | 涉及文件 | 调用数 | 难度 |
|---|---|---|---|---|
| `Events`（trigger/on/offref） | Zustand store subscribe | store.ts, main-view.ts | 8 | 低 |
| `parseYaml` | `js-yaml` | scanner.ts | 2 | 低 |
| `requestUrl` | `fetch`（Tauri 无 CORS） | marketplace.ts | 4 | 低 |

### UI 组件 API

| Obsidian API | 替换方案 | 涉及文件 | 调用数 | 难度 |
|---|---|---|---|---|
| `setIcon` | `lucide-solid` 图标组件 | 5 个 view 文件 | **21** | 低 |
| `Notice` | 自定义 Toast 组件 | 4 个 view 文件 | **19** | 低 |
| `MarkdownRenderer.render` | `marked` + `shiki` + **DOMPurify** | detail.ts, marketplace-view.ts | 2 | 中 |
| `Modal`（contentEl/onOpen/onClose/close） | 自定义 Dialog 组件 | confirm-modal.ts, install-modal.ts | 12 | 中 |
| `Setting`（setName/setDesc/addToggle/addDropdown） | 自定义表单组件 | settings.ts, install-modal.ts | 12 | 中 |

### 增强型 DOM API（最大替换量，~180+ 调用）

| Obsidian DOM API | 标准等价物 | 调用数 | 涉及文件 |
|---|---|---|---|
| `createDiv(cls/opts)` | `document.createElement("div")` + classList | ~90 | 所有 7 个 view 文件 + settings |
| `createEl(tag, opts)` | `document.createElement(tag)` | ~30 | confirm-modal, detail, list, dashboard, marketplace, install-modal |
| `createSpan(cls/opts)` | `document.createElement("span")` | ~50 | sidebar, detail, list, dashboard, marketplace, install-modal |
| `container.empty()` | `container.replaceChildren()` 或 `container.innerHTML = ""` | ~15 | 所有 view 文件 |
| `el.addClass(cls)` | `el.classList.add(cls)` | ~20 | main-view, detail, list, sidebar, dashboard, marketplace |
| `el.removeClass(cls)` | `el.classList.remove(cls)` | ~8 | main-view |
| `el.setCssProps(props)` | `Object.assign(el.style, props)` | ~10 | detail, dashboard, list |

> **注**：Solid.js 的声明式模板（JSX）会消除绝大部分 DOM API 调用。`createDiv`/`createEl`/`createSpan` 在 Solid 组件中变成 JSX 元素，`empty()` 变成条件渲染，`addClass/removeClass` 变成动态 class 绑定。这 180+ 调用不是逐个替换，而是整个渲染模式被 Solid 的响应式系统替代。

### Electron API

| API | 替换方案 | 涉及文件 | 调用数 | 难度 |
|---|---|---|---|---|
| `electron/shell.openExternal` | `@tauri-apps/plugin-shell` `open()` | sidebar.ts, dashboard.ts | 2 | 低 |
| `electron/shell.showItemInFolder` | `@tauri-apps/plugin-shell` `open()` 带 `--reveal` | detail.ts | 1 | 低 |

### Node.js API（Tauri WebView 中不可用）

这是原计划最关键的遗漏。以下 API 在浏览器 WebView 中不存在，必须用 Tauri 插件或 Rust 命令替代：

| Node.js API | 替换方案 | 涉及文件 | 难度 |
|---|---|---|---|
| `fs.readdirSync/readFileSync/statSync/existsSync/realpathSync` | `@tauri-apps/plugin-fs` 或 Tauri Rust 命令 | scanner.ts | **高** |
| `crypto.createHash("sha256")` | Web Crypto API `crypto.subtle.digest()` 或 Tauri Rust 命令 | scanner.ts | 中 |
| `os.homedir()` | `@tauri-apps/api/path` `homeDir()` | scanner.ts, tool-configs.ts | 低 |
| `fs.watch(recursive)` | `@tauri-apps/plugin-fs` watch 或 Rust `notify` crate | watcher.ts | **高** |
| `child_process.execSync` | `@tauri-apps/plugin-shell` `Command.create()` | skillkit.ts, marketplace.ts | **高** |
| `process.env.PATH` | Tauri Rust 命令 `std::env::var("PATH")` | marketplace.ts, skillkit.ts | 中 |

### Obsidian CSS 类（需在 styles.css 中移除/替换）

| Obsidian 类 | 用途 | 替换方案 |
|---|---|---|
| `.workspace-leaf-content[data-type="agentfiles-view"]` | 视图容器样式 | 直接在根元素上设置 |
| `.view-header` / `.view-content` | Obsidian 布局覆盖 | 自定义布局组件 |
| `.markdown-rendered` | Obsidian Markdown 样式钩子 | `.af-markdown-body` 自定义类 |
| `.setting-item` / `.setting-item-name` | Obsidian Setting API 生成 | `.af-setting-row` 自定义类 |
| `.mod-warning` / `.mod-cta` | Obsidian 按钮修饰符 | `.af-btn-warning` / `.af-btn-primary` |
| `.is-active` / `.is-selected` | Obsidian 状态约定 | 保留（通用约定） |
| `.copy-code-button` | Obsidian 代码块按钮 | marked 插件自定义 |

## 项目结构（迁移后）

```
agentfiles-app/
├── src-tauri/                    # Rust 后端（Tauri 生成）
│   ├── src/
│   │   ├── main.rs              # Tauri 入口
│   │   └── commands/            # Rust 命令（替代 Node.js API）
│   │       ├── scanner.rs       # fs 扫描、crypto hash、home dir
│   │       └── watcher.rs       # notify crate 文件监听
│   ├── Cargo.toml
│   └── tauri.conf.json
├── src/                          # 前端（Solid.js）
│   ├── App.tsx                   # 应用根组件，路由
│   ├── main.tsx                  # 入口
│   ├── index.html
│   ├── lib/                      # 核心逻辑（从原项目迁移）
│   │   ├── types.ts              # ✅ 直接复用
│   │   ├── tool-configs.ts       # 🔧 os.homedir → Tauri path API
│   │   ├── tool-icons.ts         # ✅ 直接复用（DOM API 兼容）
│   │   ├── scanner.ts            # 🔧 重写：fs → Tauri invoke, crypto → Web Crypto, parseYaml → js-yaml
│   │   ├── store.ts              # 🔧 重写：Events → Zustand
│   │   ├── marketplace.ts        # 🔧 重写：requestUrl → fetch, execSync → Tauri Command, process.env → Rust
│   │   ├── skillkit.ts           # 🔧 重写：execSync → Tauri Command, fs → Tauri fs plugin
│   │   └── watcher.ts            # 🔧 重写：fs.watch → Tauri Rust watcher command
│   ├── components/               # UI 组件（新建）
│   │   ├── ui/                   # 基础组件
│   │   │   ├── Toast.tsx         # 替代 Notice（19 处调用）
│   │   │   ├── Dialog.tsx        # 替代 Modal
│   │   │   ├── Icon.tsx          # 替代 setIcon（21 处调用，lucide 包装）
│   │   │   ├── Markdown.tsx      # 替代 MarkdownRenderer（marked + shiki + DOMPurify）
│   │   │   └── FormRow.tsx       # 替代 Setting（label + toggle/text/dropdown）
│   │   ├── layout/
│   │   │   ├── Sidebar.tsx       # 从 sidebar.ts 重写
│   │   │   ├── SkillList.tsx     # 从 list.ts 重写
│   │   │   └── SkillDetail.tsx   # 从 detail.ts 重写
│   │   ├── Dashboard.tsx         # 从 dashboard.ts 重写
│   │   ├── Marketplace.tsx       # 从 marketplace-view.ts 重写
│   │   └── Settings.tsx          # 从 settings.ts 重写
│   ├── hooks/
│   │   ├── useScanner.ts         # 封装 Tauri scanner invoke
│   │   └── useWatcher.ts         # 封装 Tauri watcher 事件监听
│   └── styles/
│       └── globals.css           # 从 styles.css 迁移，移除 Obsidian 类
├── tests/                        # 测试
│   ├── lib/
│   │   ├── scanner.test.ts       # scanner 核心逻辑测试
│   │   ├── store.test.ts         # store 过滤/搜索/收藏测试
│   │   └── tool-configs.test.ts  # isInstalled 路径测试
│   └── fixtures/                 # 测试用技能文件目录
│       ├── sample-skills/
│       └── sample-commands/
├── .github/
│   └── workflows/
│       ├── ci.yml                # PR 检查：lint + test + build
│       └── release.yml           # 标签推送：多平台构建 + 发布
├── package.json
├── vite.config.ts
├── vitest.config.ts
├── tsconfig.json
└── tailwind.config.js
```

### 文件复用度修正

| 原文件 | 复用状态 | 改动范围 | 理由 |
|--------|---------|---------|------|
| `types.ts` | ✅ 直接复用 | 0 | 纯类型定义 |
| `tool-icons.ts` | ✅ 直接复用 | 0 | 纯 DOM API（createElementNS） |
| `sparkline.ts` | ✅ 直接复用 | 0 | 纯 DOM API（SVG） |
| `tool-configs.ts` | 🔧 轻量改造 | ~3 行 | `os.homedir()` → Tauri path API |
| `store.ts` | 🔧 重写 | 全部 | `Events` → Zustand，逻辑保留 |
| `scanner.ts` | 🔧 重写 | 全部 | `fs.*Sync`/`crypto`/`parseYaml` 全部替换 |
| `marketplace.ts` | 🔧 重写 | 全部 | `requestUrl`/`execSync`/`process.env` 替换 |
| `skillkit.ts` | 🔧 重写 | 全部 | `execSync`/`fs.*Sync`/`os.homedir` 替换 |
| `watcher.ts` | 🔧 重写 | 全部 | `fs.watch` → Tauri Rust watcher |
| 7 个 view 文件 | ❌ 全新 | 全部 | Solid.js 重写 |
| `settings.ts` | ❌ 全新 | 全部 | Solid.js 重写 |
| `main.ts` | ❌ 全新 | 全部 | Tauri 入口 |

**真正零改动复用：3 个文件。需要改造：6 个文件。全新重写：9 个文件。**

## 分阶段执行计划

### Phase 0: 准备工作（2 天）

**目标：** 搭建脚手架、建立测试安全网、验证关键 Tauri API

**0.1 项目脚手架**

```bash
# 安装 Rust 工具链
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
# 创建 Tauri + Solid.js 项目
pnpm create tauri-app agentfiles-app --template solid-ts
# 添加依赖
cd agentfiles-app
pnpm add zustand @tauri-apps/plugin-fs @tauri-apps/plugin-shell @tauri-apps/plugin-store @tauri-apps/plugin-dialog
pnpm add -D vitest @solidjs/testing-library jsdom tailwindcss postcss autoprefixer
pnpm add js-yaml marked shiki dompurify lucide-solid
```

**0.2 测试框架建立（当前零测试）**

框架选型：**Vitest**（Vite 原生集成，零配置 TypeScript）。

测试目标与优先级：

| 测试对象 | 优先级 | 覆盖目标 | 要点 |
|---------|--------|---------|------|
| `scanner.ts` 的 `parseFrontmatter()` | P0 | 80% 行覆盖 | 3 种扫描模式的 frontmatter 解析边界 |
| `scanner.ts` 的 `extractName()` | P0 | 90% 行覆盖 | 文件名/目录名/yaml name 字段提取 |
| `scanner.ts` 的 dedup 逻辑 | P0 | 80% 行覆盖 | 跨工具同名去重 |
| `store.ts` 的 `filteredItems` | P0 | 80% 行覆盖 | 6 个过滤分支 + 搜索 + 排序 |
| `store.ts` 的 `toggleFavorite()` | P1 | 90% | 收藏状态切换 |
| `tool-configs.ts` 的 `isInstalled()` | P1 | 70% | 路径检测逻辑（需要 fs fixture） |

测试 fixture 目录：创建 `tests/fixtures/sample-skills/`，包含 3 种扫描模式的样本文件：
- `directory-with-skillmd`（如 `.claude/commands/` 目录下含 `skill.md`）
- `flat-md`（如 `.cursor/rules/` 目录下直接放 `.md` 文件）
- `mdc`（如 `.cursor/rules/` 下放 `.mdc` 文件）

**0.3 Tauri API 验证**

在 Phase 1 大规模改造前，先验证 3 个关键 Tauri API 可行性：
- `@tauri-apps/plugin-fs` 的 `readDir`/`readTextFile`/`stat` — 替代 `fs.*Sync`
- `@tauri-apps/plugin-shell` 的 `Command.create()` — 替代 `execSync`
- `crypto.subtle.digest("SHA-256")` — 替代 Node.js crypto

写一个最小 PoC：用 Tauri fs plugin 读取 `~/.claude/CLAUDE.md`，计算 SHA-256，证明核心路径可行。

**0.4 配置开发体验**

- `pnpm tauri dev` 确认 Vite HMR 正常工作
- macOS: `right-click → Inspect Element` 打开 DevTools
- Rust 日志: `src-tauri/src/main.rs` 配置 `log::info!` 输出到终端
- `tauri.conf.json` 初始配置：窗口 1200x800、标题 "AgentFiles"

**产出：** 可运行的空白应用 + 测试框架 + Tauri API PoC

### Phase 1: 核心逻辑迁移（3-4 天）

**目标：** 将所有非 UI 代码迁移到新项目，Node.js API → Tauri/Web API

**1.1 直接复用 3 个文件**

复制到 `src/lib/`，无需修改：
- `types.ts` — 纯类型定义
- `tool-icons.ts` — 纯 DOM API（`document.createElementNS`）
- `views/sparkline.ts` — 纯 DOM API（SVG）

**1.2 轻量改造 1 个文件**

`tool-configs.ts`：仅替换 `os.homedir()` → `@tauri-apps/api/path` 的 `homeDir()`。
注意：`homeDir()` 是异步的，`isInstalled()` 中的同步路径检查需改为异步或缓存 home 路径。

**1.3 重写 scanner.ts（核心改造）**

这是最大的单个文件改造。原文件使用 6 种 Node.js API：

```typescript
// 替换方案：
// 1. fs.readdirSync → invoke("scan_directory", { path })
//    或 @tauri-apps/plugin-fs readDir()（异步）
// 2. fs.readFileSync → readTextFile()（异步）
// 3. fs.statSync → stat()（异步）
// 4. fs.existsSync → exists()（异步）
// 5. fs.realpathSync → 无直接等价，用 Tauri Rust 命令 resolve_symlink
// 6. crypto.createHash("sha256") → crypto.subtle.digest("SHA-256", ...)
// 7. parseYaml → js-yaml
// 8. os.homedir → homeDir()
```

**架构决策：Tauri Rust 命令 vs JS fs plugin？**

| 方案 | 优点 | 缺点 |
|------|------|------|
| **Tauri Rust 命令**（推荐） | 性能好，不阻塞 WebView，可批量 fs 操作，proper 错误处理 | 需要写 Rust 代码 |
| JS `@tauri-apps/plugin-fs` | 不需要 Rust，迁移更简单 | 每个操作一次 IPC，大量小文件时性能差，扫描期间 WebView 可能卡顿 |

推荐方案：将 `scanAll()` 的核心逻辑写成 Rust 命令 `scan_skills`，一次性返回所有技能数据。JS 侧只需 `const items = await invoke("scan_skills", { configs: TOOL_CONFIGS })`。这样扫描 12 个工具目录 × 多个文件只需 1 次 IPC。

**1.4 重写 store.ts**

```typescript
// Zustand store 设计
import { create } from 'zustand';

interface SkillStore {
  items: Map<string, SkillItem>;
  filteredItems: SkillItem[];
  activeFilter: FilterState;
  searchQuery: string;
  sortMode: 'name' | 'usage';

  // Actions
  setFilter: (filter: FilterState) => void;
  setSearch: (query: string) => void;
  setSort: (mode: 'name' | 'usage') => void;
  toggleFavorite: (id: string) => void;
  refresh: (settings: ChopsSettings) => Promise<void>;
}

const useSkillStore = create<SkillStore>((set, get) => ({
  items: new Map(),
  filteredItems: [],
  activeFilter: { type: 'all' },
  searchQuery: '',
  sortMode: 'name',

  setFilter: (filter) => set({ activeFilter: filter }),
  setSearch: (query) => set({ searchQuery: query }),
  // filteredItems 通过 computed getter 或 subscribe 计算
  refresh: async (settings) => {
    const items = await invoke("scan_skills", { settings });
    set({ items, filteredItems: computeFiltered(items, get()) });
  },
}));
```

注意：原 store 的 `filteredItems` 是 getter，每次访问都重新计算。Zustand 中用 `subscribeWithSelector` 中间件或在 `set` 时计算好存入 state。

**1.5 重写 marketplace.ts**

- `requestUrl` → `fetch`（直通，Tauri 无 CORS）
- `execSync('bunx/npx skills add/remove')` → `Command.create('bunx', ['skills', 'add', source]).execute()`
- `process.env.PATH` → Rust 命令 `get_env_path` 或直接在 Rust Command 侧查找 bunx/npx

**1.6 重写 skillkit.ts**

- `execSync` → `Command.create('skillkit', [...args, '--json']).execute()`
- `existsSync`/`readFileSync`/`readdirSync` → Tauri fs plugin
- `os.homedir()` → `homeDir()`
- 原文件中所有 catch 块都是空的（`catch { /* empty */ }`），这次重写时应该加上 proper 错误处理和日志

**1.7 重写 watcher.ts**

两个方案：

方案 A：Rust `notify` crate 创建 watcher command，通过 Tauri event 发送变更通知给 JS。
```rust
// Rust 侧
let (tx, rx) = channel();
let mut watcher = recommended_watcher(tx)?;
// JS 侧
listen("fs-change", (event) => { store.refresh(); });
```

方案 B：轮询 `scan_skills` 命令，每 N 秒刷新。简单但延迟高。

推荐方案 A，使用 Tauri event 系统。

**1.8 验证核心逻辑**

集成测试：用 fixture 目录，调用 `invoke("scan_skills")` 验证返回数据正确。
单元测试：store 的过滤、搜索、收藏逻辑。

**产出：** 核心引擎在新环境中运行，所有 Rust 命令和 JS 库层通过测试

### Phase 2: 基础 UI 组件（2 天）

**目标：** 构建 Obsidian API 的替代 UI 组件，带 a11y

**2.1 Toast 通知组件**（替代 `Notice`，19 处调用）

功能：右下角弹出提示，自动消失（3s），支持 success/error/info 类型。
调用分布：detail(6)、dashboard(6)、install-modal(4)、marketplace-view(3)。

**2.2 Dialog 模态框组件**（替代 `Modal`，12 处调用）

两个模态框需复现的 API 接口：
- `ConfirmModal`：标题 + 消息 + 取消/确认按钮，`onConfirm` 回调
- `InstallSkillModal`：标题 + 来源信息 + 全局安装 toggle + 每个 agent 的 toggle 列表 + 安装按钮

必须包含：`aria-modal="true"`、焦点陷阱（focus trap）、Escape 关闭。

**2.3 Icon 图标组件**（替代 `setIcon`，21 处调用）

完整图标清单（全部来自 lucide，lucide-solid 已内置）：

| 图标名 | 调用数 | 用途 |
|--------|-------|------|
| `layers` | 1 | 全部技能 |
| `star` / `star-off` | 3 | 收藏切换 |
| `bar-chart-2` | 2 | 仪表盘 |
| `shopping-bag` | 1 | 市场 |
| `folder` | 1 | 收藏夹 |
| `folder-git-2` | 1 | 项目 |
| `folder-open` | 1 | 在资源管理器中打开 |
| `sparkles` | 2 | 技能类型 |
| `terminal` | 2 | 命令类型、会话消耗 |
| `bot` | 1 | Agent 类型 |
| `scroll` | 1 | Rule 类型 |
| `filter` | 1 | 筛选按钮 |
| `arrow-down-wide-narrow` | 2 | 按使用量排序 |
| `arrow-down-a-z` | 2 | 按名称排序 |
| `eye` / `pencil` | 2 | 预览/编辑切换 |
| `trash-2` | 1 | 删除 |
| `file-text` | 1 | 空状态 |
| `alert-triangle` | 2 | 警告 |
| `download` | 2 | 下载计数 |
| `activity` | 1 | 调用统计 |
| `package` | 1 | 已安装统计 |
| `flame` | 1 | 消耗总成本 |
| `trending-up` | 1 | 每日平均消耗 |
| `zap` | 1 | API 调用消耗 |

另：12 个工具的自定义 SVG 图标在 `tool-icons.ts` 中，已直接复用。

**2.4 Markdown 渲染组件**（替代 `MarkdownRenderer`）

```typescript
// 替代 MarkdownRenderer.render(app, content, el, path, component)
// 新 API：
<Markdown content={item.content} sourcePath={item.filePath} />

// 实现：marked + shiki + DOMPurify
import { marked } from 'marked';
import { createHighlighter } from 'shiki';
import DOMPurify from 'dompurify';

// 必须用 DOMPurify 防止 XSS（用户技能内容不可信）
const html = DOMPurify.sanitize(await marked(content));
```

两种使用场景：
- `detail.ts`：传 `item.filePath` 用于链接解析，传组件引用用于生命周期
- `marketplace-view.ts`：传空字符串（远程内容无本地文件），当前有内存泄漏（模块级单例 `Component` 永不销毁）— 迁移时修复

**2.5 设置表单组件**（替代 `Setting`，12 处调用）

Obsidian Setting API 使用的接口：`setName`、`setDesc`、`addToggle`、`addText`、`addDropdown`、`setHeading`、`nameEl`。

Solid.js 等价组件：
```tsx
<FormRow label="File watching" description="Automatically detect changes to skill files">
  <Toggle checked={watchEnabled} onChange={setWatchEnabled} />
</FormRow>
```

**2.6 a11y 基础要求**

所有 Phase 2 组件必须满足：
- Toast: `role="status"` + `aria-live="polite"`
- Dialog: `aria-modal`、焦点陷阱、Escape 关闭、打开时聚焦首个交互元素
- 表单控件: `<label>` 关联、错误消息 `aria-describedby`
- 键盘导航: 三栏布局 Tab/Shift-Tab 切换，列表中 Arrow 上下选择

**产出：** 完整的 UI 基础组件库，API 覆盖所有 Obsidian UI 需求，a11y 内建

### Phase 3: 页面视图重写（4-5 天）

**目标：** 用 Solid.js 重写所有视图，180+ DOM API 调用全部被 JSX 替代

按依赖关系从底到顶重写：

**3.1 Sidebar 侧边栏**（从 sidebar.ts 重写，253 行 → ~200 行）
- 4 个分区：Library（All/Favorites）、Types（Skills/Commands/Agents/Rules）、Tools（12 个工具）、Projects + Collections
- 筛选逻辑 + 选中态（`.is-active`）
- 底部 skillkit CTA 和 marketplace/dashboard 导航
- 依赖：Icon 组件、tool-configs、tool-icons
- 特殊处理：`shell.openExternal` → `@tauri-apps/plugin-shell` `open()`

**3.2 SkillList 技能列表**（从 list.ts 重写，185 行 → ~150 行）
- 卡片列表 + 搜索输入 + 筛选下拉 + 排序切换
- 筛选选项：All/Stale/Heavy/Oversized/Conflict（硬编码字符串，见 i18n 章节）
- 依赖：Icon 组件、store
- 性能：Solid.js `<For>` 组件默认 keyed，大数据量时考虑虚拟滚动

**3.3 SkillDetail 详情面板**（从 detail.ts 重写，382 行 → ~300 行，最大视图）
- 工具栏：收藏、预览/编辑切换、在文件管理器中打开、删除
- Frontmatter 元数据展示（key-value 表格）
- Markdown 预览（DOMPurify 净化）+ 纯文本编辑器（textarea）
- 用量统计、Sparkline 图表、警告、冲突、追踪、精简操作
- 键盘：Cmd+S 保存、Tab 插入缩进
- 特殊处理：`shell.showItemInFolder` → `@tauri-apps/plugin-shell` `open(path)` 加 reveal 逻辑
- 当前 bug 修复：`MarkdownRenderer.render` 的第 5 参数传了非 Component 的 `this`，迁移时不再有此问题

**3.4 Dashboard 仪表盘**（从 dashboard.ts 重写，212 行 → ~180 行）
- 概览统计卡片（Activity/Active Skills/Installed/Stale）
- Burn rate 图表、Context tax 分析
- Model breakdown、每日消耗趋势
- 操作按钮：Update skillkit stats、Scan sessions、Prune stale
- 依赖：sparkline、Toast、Icon、store
- 当前 bug 修复：skillkit `enrichWithSkillkit()` 中 3 个阻塞 `execSync` 调用，迁移为并行 async

**3.5 Marketplace 市场**（从 marketplace-view.ts 重写，254 行 → ~220 行）
- 搜索（300ms debounce）+ Popular/Newest 分类
- 技能卡片列表 + 详情预览（双栏）
- 安装/卸载功能（调用 marketplace lib）
- 依赖：Markdown、Toast、Icon、Dialog、marketplace lib
- 当前 bug 修复：模块级单例 `Component()` 导致内存泄漏，Solid.js 生命周期自动解决

**3.6 Settings 设置页**（从 settings.ts 重写，~100 行 → ~120 行）
- 替代 Obsidian PluginSettingTab（8 个 Setting 实例）
- 设置项：File watching toggle + debounce 输入、Package runner 下拉、Project scanning toggle + home dir 输入、Custom scan paths、Tools 开关列表
- 持久化：`@tauri-apps/plugin-store`
- 依赖：FormRow 组件

**3.7 主布局 + 路由**（从 main-view.ts 重写，160 行 → ~100 行）
- 三栏布局（sidebar + list + detail），CSS Grid
- 视图切换（browse / dashboard / marketplace）
- Solid.js Router 或手动 tab 切换
- 订阅 Zustand store 重新渲染

**产出：** 功能完整的桌面应用 UI

### Phase 4: 集成与发布准备（3 天）

**目标：** 安全加固、数据迁移、CI/CD、打包发布

**4.1 安全加固**

`tauri.conf.json` CSP 配置：
```json
{
  "security": {
    "csp": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:;"
  }
}
```

Markdown 渲染安全：所有用户内容（技能文件、市场描述）通过 DOMPurify 净化后再渲染。
命令注入防护：`skillkit.ts` 和 `marketplace.ts` 中的 shell 命令改用参数数组而非字符串拼接。

文件系统权限收窄（替代 `$HOME/**` 全权限）：
```json
{
  "permissions": ["fs:read", "shell:execute", "dialog:default"],
  "scope": {
    "allow": [
      "$HOME/.claude/**", "$HOME/.cursor/**", "$HOME/.codex/**",
      "$HOME/.windsurf/**", "$HOME/.amp/**", "$HOME/.opencode/**",
      "$HOME/.github/**", "$HOME/.config/**", "$HOME/Projects/**"
    ]
  }
}
```
project scanning 遍历时，对不在 scope 内的目录跳过并在 UI 提示用户手动添加路径。

代码签名：macOS 需 Apple Developer ID 签名 + 公证（否则 Gatekeeper 拦截）。Windows 需代码签名证书（否则 SmartScreen 警告）。

**4.2 数据迁移**

Obsidian 插件用户数据存储在 `.obsidian/plugins/agentfiles/data.json`，结构为 `ChopsSettings`（types.ts:69-91）。

首次启动迁移向导：
1. 扫描常见 vault 路径或让用户选择 vault 目录
2. 读取 `.obsidian/plugins/agentfiles/data.json`
3. 提取 `favorites`（skill ID 数组）、`collections`（map）、`tools`（工具开关 map）、其他设置
4. 写入 Tauri `plugin-store` 的 `settings.json`
5. Skill ID 是 SHA-256 哈希截断（基于文件路径），路径不变则 ID 不变，无需转换

```typescript
// 迁移逻辑示意
async function migrateFromObsidian(vaultPath: string) {
  const obsidianData = await readTextFile(`${vaultPath}/.obsidian/plugins/agentfiles/data.json`);
  const settings = JSON.parse(obsidianData) as ChopsSettings;
  const store = new Store('settings.json');
  await store.set('favorites', settings.favorites);
  await store.set('collections', settings.collections);
  await store.set('tools', settings.tools);
  // ... 其余字段
}
```

**4.3 CI/CD 流水线**

```yaml
# .github/workflows/ci.yml — PR 检查
name: CI
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps: [checkout, pnpm install, pnpm test, pnpm lint]
  build:
    runs-on: ubuntu-latest
    steps: [checkout, pnpm install, pnpm tauri build]

# .github/workflows/release.yml — 标签发布
name: Release
on:
  push:
    tags: ['v*']
jobs:
  release:
    strategy:
      matrix:
        platform: [macos-latest, windows-latest, ubuntu-latest]
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-toolchain@stable
      - uses: pnpm/action-setup@v2
      - run: pnpm install
      - uses: tauri-apps/tauri-action@v0
        with:
          tagName: ${{ github.ref_name }}
          releaseName: 'AgentFiles ${{ github.ref_name }}'
```

**4.4 自动更新**

Tauri 2.0 updater 配置 GitHub Releases 作为更新源。`tauri.conf.json`:
```json
{
  "updater": {
    "endpoints": ["https://github.com/OWNER/agentfiles/releases/latest/download/latest.json"],
    "pubkey": "..."
  }
}
```

**4.5 错误处理与日志**

- Rust 侧：`tauri-plugin-log`，日志写入 `~/Library/Logs/com.agentfiles.app/`
- JS 侧：Solid.js `ErrorBoundary` 组件捕获渲染错误
- 文件系统权限拒绝：友好提示 + 引导用户调整路径
- CLI 命令失败：Toast 通知 + 日志记录（替代当前的静默 catch）

**4.6 打包发布**

```bash
pnpm tauri build
# macOS: .dmg (+ 代码签名 + 公证)
# Windows: .msi / .exe (+ 签名)
# Linux: .AppImage / .deb
```

**4.7 Obsidian 插件决策**

需要明确选择：

| 方案 | 优点 | 缺点 |
|------|------|------|
| **保留双版本** | 不影响现有用户 | 双倍维护、构建配置冲突 |
| **废弃插件，专注 Tauri** | 单一代码库、集中精力 | 现有 Obsidian 用户失去更新 |
| **插件进入维护模式** | 平衡过渡 | 需维护两个版本直到迁移完成 |

推荐：**插件进入维护模式**（仅修复关键 bug），Tauri 版本稳定后废弃插件。

**产出：** 可分发的桌面应用安装包 + CI/CD + 安全加固 + 数据迁移

## 风险与应对

| 风险 | 影响 | 应对 |
|------|------|------|
| **Node.js API 不可用（最关键）** | scanner/skillkit/watcher 全部无法运行 | Phase 0 先验证 Tauri API PoC，失败则切换到 Electron |
| Tauri fs 权限限制 home 目录遍历 | project scanning 功能受限 | 收窄 scope 到已知工具目录 + 用户自定义路径 |
| 零测试覆盖，重写无安全网 | 引入回归 bug | Phase 0 先补 scanner + store 单测，覆盖核心路径 |
| Rust 命令开发增加复杂度 | 工期延长 | 仅 scanner 和 watcher 用 Rust，其余用 JS plugin |
| skillkit CLI 在 Tauri shell 中行为差异 | 分析功能异常 | Phase 1 专项验证 Command API |
| styles.css 33KB（1866 行）全量迁移 | UI 样式不一致 | Phase 3 直接引入原 CSS，移除 Obsidian 类，后续逐步 Tailwind |
| macOS 代码签名和公证 | 未签名应用被 Gatekeeper 拦截 | 需 Apple Developer ID（$99/年），或初期仅分发 .app.tar.gz |
| 现有 Obsidian 用户数据丢失 | 收藏/收藏夹/设置丢失 | Phase 4 首次启动迁移向导 |
| marketplace-view.ts 内存泄漏 | 长时间使用后内存增长 | Solid.js 生命周期自动解决，迁移时消除单例 Component |

## 工期估算（修正后）

| 阶段 | 工作量 | 累计 | 变化原因 |
|------|--------|------|---------|
| Phase 0: 准备 | 2 天 | 2 天 | +1 天：测试框架 + Tauri API PoC |
| Phase 1: 核心逻辑 | 3-4 天 | 5-6 天 | +1-2 天：Node.js → Tauri API 重写量被低估 |
| Phase 2: 基础 UI 组件 | 2 天 | 7-8 天 | 不变 |
| Phase 3: 页面视图 | 4-5 天 | 11-13 天 | +1 天：DOM API 调用量（180+）多于预期 |
| Phase 4: 集成发布 | 3 天 | 14-16 天 | +1 天：安全、数据迁移、CI/CD |

总计约 **3-3.5 周**（1 人全职）。原计划 2-2.5 周低估了 Node.js API 替换和 UI 层改造量。

## 建议执行顺序

如果时间有限，优先级排序：

1. **Phase 0**（必做）— 脚手架 + 测试 + Tauri API 验证
2. **Phase 1**（必做）— 核心引擎跑起来
3. **Phase 3.1-3.3**（高优）— 浏览功能是核心体验
4. **Phase 2**（并行）— UI 组件边写边用
5. **Phase 3.4-3.7**（中优）— dashboard/marketplace/settings
6. **Phase 4**（收尾）— 安全、数据迁移、CI/CD、打包

## 补充章节

### i18n 策略

当前状态：60+ 硬编码英文字符串分布在所有 view 文件中。无 i18n 框架。

**v1 决策：不做 i18n，但为未来预留接口。**

具体做法：
1. 创建 `src/lib/strings.ts`，导出所有用户可见字符串的常量对象
2. 组件中使用 `t("skills.filter.all")` 而非硬编码 `"All"`
3. 后续加 `@solid-primitives/i18n` 只需替换 `t()` 实现

需要提取的字符串清单（约 60 条）：
- 侧边栏标签："Skills"、"Commands"、"Agents"、"Rules"、"No collections yet"、"Unlock analytics"
- 筛选选项："All"、"Stale"、"Heavy"、"Oversized"、"Conflict"
- 空状态："No skills found"、"Select a skill to view"、"Dashboard requires skillkit"
- 设置标签："File watching"、"Automatically detect changes..."、"Package runner"、"Custom scan paths"
- 时间格式：`formatLastUsed()` 返回 "5m ago"、"2d ago" — 改用 `Intl.RelativeTimeFormat`
- Toast 消息：所有 19 处 `new Notice()` 的文本内容

### 性能优化策略

**扫描性能**：当前 `scanAll()` 是全同步（12 工具 × readdirSync + readFileSync × N 文件），在 Obsidian Electron 中也阻塞主进程。Tauri 迁移是改善的机会：

1. Rust 侧 `scan_skills` 命令：并行读取所有工具目录（`tokio::join!` 或 `rayon` 并行迭代），一次 IPC 返回全部结果
2. 增量扫描：Rust 侧缓存上次扫描结果，仅检查 mtime 变化的文件
3. `enrichWithSkillkit()` 中 3 个 `execSync` 改为并行 `Command.create()` 调用

**渲染性能**：
1. Solid.js `<For>` 组件默认 keyed diff，比 Obsidian imperative DOM 的 `empty() + 重建` 高效得多
2. `filteredItems` 计算：Zustand 中用 `subscribeWithSelector` 避免无效重渲染
3. 虚拟滚动：如果单个用户技能数 > 200，集成 `@tanstack/solid-virtual`

**启动性能**：
1. 首次渲染前先显示骨架屏
2. 扫描在后台进行，先显示缓存结果
3. Dashboard 数据缓存（当前 `~/.skillkit/dashboard-cache.json`）保持不变

### 错误处理改进

当前代码的 catch 块几乎全部为空（`catch { /* empty */ }`），共 8 处静默吞错。迁移时应统一改进：

```typescript
// 迁移前：scanner.ts:42-44
catch { /* empty */ }

// 迁移后
catch (error) {
  logger.warn(`Failed to parse frontmatter for ${filePath}`, { error });
  return { ...DEFAULT_FRONTMATTER, _parseError: true };
}
```

Tauri 环境下的错误处理分层：
- **Rust 层**：文件系统错误 → 返回结构化错误（PermissionDenied / NotFound / Other）
- **JS lib 层**：catch 并记录到日志，返回空数据而非 crash
- **UI 层**：Solid.js `ErrorBoundary` 捕获渲染错误，显示回退 UI
- **用户层**：Toast 显示可操作的错误信息（如 "Permission denied for ~/.config — click to adjust settings"）

### Lucide 图标迁移完整清单

所有 21 处 `setIcon` 调用对应的 lucide-solid 组件名（已验证 lucide 包含全部图标）：

```
Layers, Star, StarOff, BarChart2, ShoppingBag, Folder, FolderGit2,
FolderOpen, Sparkles, Terminal, Bot, Scroll, Filter,
ArrowDownWideNarrow, ArrowDownAZ, Eye, Pencil, Trash2, FileText,
AlertTriangle, Download, Activity, Package, Flame, TrendingUp, Zap
```

另外 12 个 AI 工具的自定义 SVG 图标在 `tool-icons.ts` 中，不依赖 lucide，可直接复用。
