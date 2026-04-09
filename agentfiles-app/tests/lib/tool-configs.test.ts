import { afterEach, describe, expect, it, vi } from "vitest";

const homeDirMock = vi.fn(async () => "/Users/tester");
const joinMock = vi.fn(async (...segments: string[]) =>
  segments
    .join("/")
    .replace(/\/+/g, "/")
    .replace(":/", "://"),
);
const findBinaryMock = vi.fn(async (_name: string) => null);
const pathExistsMock = vi.fn(async (_path: string) => false);
const getUserHomeDirMock = vi.fn(async () => "/Users/tester");

vi.mock("@tauri-apps/api/path", () => ({
  homeDir: homeDirMock,
  join: joinMock,
}));

vi.mock("../../src/lib/runtime", () => ({
  findBinary: findBinaryMock,
  getUserHomeDir: getUserHomeDirMock,
  pathExists: pathExistsMock,
}));

describe("tool-configs", () => {
  afterEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();

    const { resetToolConfigsCache } = await import("../../src/lib/tool-configs");
    resetToolConfigsCache();
  });

  it("reuses the shared runtime binary search when resolving installed tools", async () => {
    findBinaryMock.mockImplementation(async (name: string) =>
      name === "codex" ? "/opt/homebrew/bin/codex" : null,
    );

    const { getInstalledToolConfigs } = await import("../../src/lib/tool-configs");
    const configs = await getInstalledToolConfigs();

    expect(findBinaryMock).toHaveBeenCalledWith("claude");
    expect(findBinaryMock).toHaveBeenCalledWith("codex");
    expect(configs.map((config) => config.id)).toContain("codex");
  });

  it("builds XDG-backed tool paths from the cached runtime home directory", async () => {
    pathExistsMock.mockImplementation(async (path: string) =>
      path === "/Users/tester/.config/amp/config.json",
    );

    const { getToolConfigs } = await import("../../src/lib/tool-configs");
    const configs = await getToolConfigs();
    const amp = configs.find((config) => config.id === "amp");

    expect(getUserHomeDirMock).toHaveBeenCalledTimes(1);
    expect(amp?.paths[0]?.baseDir).toBe("/Users/tester/.config/amp/skills");
    expect(amp?.isInstalled()).toBe(true);
  });
});
