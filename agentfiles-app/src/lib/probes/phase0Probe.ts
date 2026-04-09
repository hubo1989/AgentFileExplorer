import { homeDir, join } from "@tauri-apps/api/path";
import { readTextFile, exists } from "@tauri-apps/plugin-fs";
import { fetch } from "@tauri-apps/plugin-http";
import { Command } from "@tauri-apps/plugin-shell";

export interface Phase0ProbeReport {
  checkedAt: string;
  claudePath: string;
  fileExists: boolean;
  fileSize: number | null;
  sha256: string | null;
  shellOutput: string | null;
  httpStatus: number | null;
  httpPreview: string | null;
  errors: string[];
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function runPhase0Probe(): Promise<Phase0ProbeReport> {
  const errors: string[] = [];
  const userHome = await homeDir();
  const claudePath = await join(userHome, ".claude", "CLAUDE.md");

  let fileExists = false;
  let fileSize: number | null = null;
  let sha256: string | null = null;
  let shellOutput: string | null = null;
  let httpStatus: number | null = null;
  let httpPreview: string | null = null;

  try {
    fileExists = await exists(claudePath);
    if (fileExists) {
      const text = await readTextFile(claudePath);
      fileSize = text.length;
      sha256 = await sha256Hex(text);
    }
  } catch (error) {
    errors.push(`fs probe failed: ${String(error)}`);
  }

  try {
    const result = await Command.create("echo-probe", ["phase0-shell-ok"]).execute();
    shellOutput = result.stdout.trim() || result.stderr.trim() || null;
  } catch (error) {
    errors.push(`shell probe failed: ${String(error)}`);
  }

  try {
    const response = await fetch("https://skills.sh/api/search?q=react&limit=1");
    const body = (await response.json()) as {
      skills?: Array<{ name?: string }>;
    };
    httpStatus = response.status;
    httpPreview = body.skills?.[0]?.name ?? null;
  } catch (error) {
    errors.push(`http probe failed: ${String(error)}`);
  }

  return {
    checkedAt: new Date().toISOString(),
    claudePath,
    fileExists,
    fileSize,
    sha256,
    shellOutput,
    httpStatus,
    httpPreview,
    errors,
  };
}
