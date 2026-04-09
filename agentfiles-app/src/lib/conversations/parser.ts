import { homeDir, join, basename } from "@tauri-apps/api/path";
import { readDir, readTextFile, exists } from "@tauri-apps/plugin-fs";
import type { ConversationItem, ConversationMessage } from "../types";

const MAX_LINES_PER_FILE = 500;

function readableProjectName(encoded: string, home: string): string {
  const homeParts = home.split("/").filter(Boolean);
  const encodedHome = homeParts.join("-");
  let name = encoded;
  if (name.startsWith(encodedHome + "-")) {
    name = name.slice(encodedHome.length + 1);
  } else if (name.startsWith("-")) {
    name = name.slice(1);
    const homePrefix = homeParts.join("-") + "-";
    if (name.startsWith(homePrefix)) {
      name = name.slice(homePrefix.length);
    }
  }
  const parts = name.split("-").filter(Boolean);
  if (parts.length <= 2) return parts.join("-") || "root";
  return parts.slice(-2).join("-");
}

function extractText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const block of content) {
      if (typeof block === "object" && block !== null) {
        const b = block as Record<string, unknown>;
        if (b.type === "text" && typeof b.text === "string") {
          parts.push(b.text);
        }
      }
    }
    return parts.join("\n");
  }
  return "";
}

function extractToolCalls(content: unknown): string[] {
  if (!Array.isArray(content)) return [];
  const tools: string[] = [];
  for (const block of content) {
    if (typeof block === "object" && block !== null) {
      const b = block as Record<string, unknown>;
      if (b.type === "tool_use" && typeof b.name === "string") {
        tools.push(b.name);
      }
    }
  }
  return tools;
}

function extractMessages(lines: string[]): {
  messages: ConversationMessage[];
  firstTimestamp: string;
  lastTimestamp: string;
} {
  const messages: ConversationMessage[] = [];
  let firstTimestamp = "";
  let lastTimestamp = "";

  for (const line of lines) {
    try {
      const entry = JSON.parse(line);
      const ts = entry.timestamp as string | undefined;
      if (ts) {
        if (!firstTimestamp) firstTimestamp = ts;
        lastTimestamp = ts;
      }

      if (entry.type === "user") {
        const msg = entry.message as { role?: string; content?: unknown } | undefined;
        if (!msg) continue;
        const text = extractText(msg.content);
        if (text) {
          messages.push({ role: "human", text, timestamp: ts || "" });
        }
      }

      if (entry.type === "assistant") {
        const msg = entry.message as { role?: string; content?: unknown } | undefined;
        if (!msg) continue;
        const text = extractText(msg.content);
        const toolCalls = extractToolCalls(msg.content);
        if (text) {
          messages.push({
            role: "assistant",
            text,
            timestamp: ts || "",
            toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
          });
        }
      }
    } catch { /* skip malformed */ }
  }

  return { messages, firstTimestamp, lastTimestamp };
}

interface ConversationMeta {
  uuid: string;
  project: string;
  projectPath: string;
  filePath: string;
  fileSize: number;
}

async function collectMeta(): Promise<ConversationMeta[]> {
  const metas: ConversationMeta[] = [];
  const home = await homeDir();
  const projectsDir = await join(home, ".claude", "projects");

  if (!(await exists(projectsDir))) return metas;

  let projectDirs: string[];
  try {
    const entries = await readDir(projectsDir);
    projectDirs = entries.filter((e) => e.isDirectory).map((e) => e.name);
  } catch { return metas; }

  for (const projDir of projectDirs) {
    const projPath = await join(projectsDir, projDir);
    const projectName = readableProjectName(projDir, home);

    let files: string[];
    try {
      const entries = await readDir(projPath);
      files = entries.filter((e) => e.isFile && e.name.endsWith(".jsonl")).map((e) => e.name);
    } catch { continue; }

    for (const file of files) {
      const filePath = await join(projPath, file);
      try {
        metas.push({
          uuid: await basename(file, ".jsonl"),
          project: projectName,
          projectPath: projPath,
          filePath,
          fileSize: 0, // will be populated during parse
        });
      } catch { continue; }
    }
  }

  return metas;
}

async function parseFile(meta: ConversationMeta): Promise<ConversationItem | null> {
  try {
    const raw = await readTextFile(meta.filePath);
    const allLines = raw.split("\n").filter((l) => l.trim());
    if (allLines.length === 0) return null;

    const lines = allLines.length > MAX_LINES_PER_FILE
      ? allLines.slice(0, MAX_LINES_PER_FILE)
      : allLines;

    const { messages, firstTimestamp, lastTimestamp } = extractMessages(lines);
    if (messages.length === 0) return null;

    const firstHuman = messages.find((m) => m.role === "human");
    const title = firstHuman
      ? firstHuman.text.slice(0, 120).replace(/\n/g, " ")
      : "(empty conversation)";

    return {
      id: meta.uuid,
      uuid: meta.uuid,
      project: meta.project,
      projectPath: meta.projectPath,
      title,
      messages,
      messageCount: messages.length,
      firstTimestamp,
      lastTimestamp,
      tags: [],
      customTags: [],
      isFavorite: false,
      filePath: meta.filePath,
    };
  } catch { return null; }
}

export async function parseAllConversations(): Promise<ConversationItem[]> {
  const metas = await collectMeta();
  const conversations: ConversationItem[] = [];
  const BATCH_SIZE = 20;

  for (let i = 0; i < metas.length; i += BATCH_SIZE) {
    const batch = metas.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(batch.map((meta) => parseFile(meta)));
    for (const r of results) {
      if (r) conversations.push(r);
    }
  }

  conversations.sort((a, b) => (b.lastTimestamp || "").localeCompare(a.lastTimestamp || ""));
  return conversations;
}
