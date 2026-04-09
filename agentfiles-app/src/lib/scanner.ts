import { homeDir, join } from "@tauri-apps/api/path";
import { invoke } from "@tauri-apps/api/core";
import { readDir } from "@tauri-apps/plugin-fs";
import { extractName, mergeScannedItems, parseFrontmatter } from "./core/scannerSemantics";
import { getInstalledToolConfigs } from "./tool-configs";
import type {
  ChopsSettings,
  ScanPattern,
  SkillItem,
  SkillType,
  ToolConfig,
} from "./types";

const PROJECT_SKIP_DIRS = new Set([
  "node_modules",
  ".Trash",
  "Library",
  "Applications",
  "Music",
  "Movies",
  "Pictures",
  "Public",
]);

export interface ScanTarget {
  toolId: string;
  baseDir: string;
  type: SkillType;
  pattern: ScanPattern;
}

export interface ScannedSkillFile {
  toolId: string;
  type: SkillType;
  pattern: ScanPattern;
  filePath: string;
  realPath: string;
  dirPath: string;
  content: string;
  lastModified: number;
  fileSize: number;
}

interface ScannerDependencies {
  getToolConfigs?: () => Promise<ToolConfig[]>;
  invokeScan?: (targets: ScanTarget[]) => Promise<ScannedSkillFile[]>;
  readProjectRoots?: (projectsHomeDir: string) => Promise<string[]>;
  resolveHomeDir?: () => Promise<string>;
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "");
}

function toHomeRelativePath(path: string, home: string): string | null {
  const normalizedPath = normalizePath(path);
  const normalizedHome = normalizePath(home);
  if (normalizedPath === normalizedHome) {
    return "";
  }
  if (!normalizedPath.startsWith(`${normalizedHome}/`)) {
    return null;
  }
  return normalizedPath.slice(normalizedHome.length + 1);
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function hashPath(filePath: string): Promise<string> {
  return (await sha256Hex(filePath)).slice(0, 12);
}

export async function buildSkillItemsFromScan(
  scannedFiles: ScannedSkillFile[],
  settings: ChopsSettings,
): Promise<Map<string, SkillItem>> {
  const entries = await Promise.all(
    scannedFiles.map(async (scannedFile) => {
      const { frontmatter, content } = parseFrontmatter(scannedFile.content);
      const id = await hashPath(scannedFile.realPath);
      const item: SkillItem = {
        id,
        name: extractName(
          frontmatter,
          content,
          scannedFile.filePath,
          scannedFile.pattern,
        ),
        description:
          typeof frontmatter.description === "string"
            ? frontmatter.description
            : "",
        type: scannedFile.type,
        tools: [scannedFile.toolId],
        filePath: scannedFile.filePath,
        realPath: scannedFile.realPath,
        dirPath: scannedFile.dirPath,
        content: scannedFile.content,
        frontmatter,
        lastModified: scannedFile.lastModified,
        fileSize: scannedFile.fileSize,
        isFavorite: false,
        collections: [],
      };

      return { item, toolId: scannedFile.toolId };
    }),
  );

  return mergeScannedItems(entries, settings);
}

export function buildProjectSkillTargets(
  projectRoot: string,
  toolId = "claude-code",
): ScanTarget[] {
  return [
    { toolId, baseDir: `${projectRoot}/.claude/skills`, type: "skill", pattern: "directory-with-skillmd" },
    { toolId, baseDir: `${projectRoot}/.claude/commands`, type: "command", pattern: "flat-md" },
    { toolId, baseDir: `${projectRoot}/.claude/agents`, type: "agent", pattern: "flat-md" },
    { toolId, baseDir: `${projectRoot}/.cursor/skills`, type: "skill", pattern: "directory-with-skillmd" },
    { toolId, baseDir: `${projectRoot}/.codex/skills`, type: "skill", pattern: "directory-with-skillmd" },
  ];
}

export function getProjectName(filePath: string, projectsHomeDir: string): string {
  const normalizedFilePath = normalizePath(filePath);
  const normalizedProjectsHomeDir = normalizePath(projectsHomeDir);
  if (!normalizedProjectsHomeDir) {
    return "global";
  }

  if (!normalizedFilePath.startsWith(`${normalizedProjectsHomeDir}/`)) {
    return "global";
  }

  const rest = normalizedFilePath.slice(normalizedProjectsHomeDir.length + 1);
  const parts = rest.split("/");
  if (parts.length > 1 && !parts[0].startsWith(".")) {
    return parts[0];
  }

  return "global";
}

function buildToolScanTargets(
  toolConfigs: ToolConfig[],
  settings: ChopsSettings,
): ScanTarget[] {
  return toolConfigs.flatMap((tool) => {
    const toolSettings = settings.tools[tool.id];
    if (toolSettings && !toolSettings.enabled) {
      return [];
    }

    return [...tool.paths, ...tool.agentPaths].map((skillPath) => ({
      toolId: tool.id,
      baseDir: skillPath.baseDir,
      type: skillPath.type,
      pattern: skillPath.pattern,
    }));
  });
}

async function defaultReadProjectRoots(projectsHomeDir: string): Promise<string[]> {
  try {
    const entries = await readDir(projectsHomeDir);
    return entries
      .filter(
        (entry) =>
          (entry.isDirectory || entry.isSymlink) &&
          !PROJECT_SKIP_DIRS.has(entry.name),
      )
      .map((entry) => normalizePath(`${projectsHomeDir}/${entry.name}`));
  } catch {
    return [];
  }
}

async function buildProjectScanTargets(
  projectsHomeDir: string,
  toolConfigs: ToolConfig[],
  readProjectRootsFn: (projectsHomeDir: string) => Promise<string[]>,
  home: string,
): Promise<ScanTarget[]> {
  const projectRoots = await readProjectRootsFn(projectsHomeDir);
  const targets: ScanTarget[] = [];

  for (const projectRoot of projectRoots) {
    for (const tool of toolConfigs) {
      for (const skillPath of [...tool.paths, ...tool.agentPaths]) {
        const relativePath = toHomeRelativePath(skillPath.baseDir, home);
        if (!relativePath) {
          continue;
        }

        const segments = relativePath.split("/").filter(Boolean);
        if (segments.length === 0) {
          continue;
        }

        targets.push({
          toolId: tool.id,
          baseDir: normalizePath(await join(projectRoot, ...segments)),
          type: skillPath.type,
          pattern: skillPath.pattern,
        });
      }
    }
  }

  return targets;
}

async function invokeScanSkills(targets: ScanTarget[]): Promise<ScannedSkillFile[]> {
  return invoke<ScannedSkillFile[]>("scan_skills", { targets });
}

export async function scanAll(
  settings: ChopsSettings,
  dependencies: ScannerDependencies = {},
): Promise<Map<string, SkillItem>> {
  const getToolConfigs = dependencies.getToolConfigs ?? getInstalledToolConfigs;
  const invokeScan = dependencies.invokeScan ?? invokeScanSkills;
  const readProjectRoots = dependencies.readProjectRoots ?? defaultReadProjectRoots;
  const resolveHomeDir = dependencies.resolveHomeDir ?? homeDir;

  const [toolConfigs, home] = await Promise.all([
    getToolConfigs(),
    resolveHomeDir(),
  ]);

  const targets = buildToolScanTargets(toolConfigs, settings);

  for (const projectPath of settings.customScanPaths) {
    targets.push(...buildProjectSkillTargets(normalizePath(projectPath)));
  }

  if (settings.projectScanEnabled) {
    const projectsHomeDir = normalizePath(settings.projectsHomeDir || home);
    targets.push(
      ...(await buildProjectScanTargets(
        projectsHomeDir,
        toolConfigs,
        readProjectRoots,
        normalizePath(home),
      )),
    );
  }

  if (targets.length === 0) {
    return new Map();
  }

  const scannedFiles = await invokeScan(targets);
  return buildSkillItemsFromScan(scannedFiles, settings);
}

export async function getWatchPaths(
  settings: ChopsSettings,
  dependencies: ScannerDependencies = {},
): Promise<string[]> {
  const getToolConfigs = dependencies.getToolConfigs ?? getInstalledToolConfigs;
  const readProjectRoots = dependencies.readProjectRoots ?? defaultReadProjectRoots;
  const resolveHomeDir = dependencies.resolveHomeDir ?? homeDir;
  const [toolConfigs, home] = await Promise.all([
    getToolConfigs(),
    resolveHomeDir(),
  ]);

  const targets = buildToolScanTargets(toolConfigs, settings);
  for (const projectPath of settings.customScanPaths) {
    targets.push(...buildProjectSkillTargets(normalizePath(projectPath)));
  }

  if (settings.projectScanEnabled) {
    const projectsHomeDir = normalizePath(settings.projectsHomeDir || home);
    targets.push(
      ...(await buildProjectScanTargets(
        projectsHomeDir,
        toolConfigs,
        readProjectRoots,
        normalizePath(home),
      )),
    );
  }

  return [...new Set(targets.map((target) => target.baseDir))];
}
