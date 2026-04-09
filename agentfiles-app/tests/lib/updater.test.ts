import { describe, expect, it, vi } from "vitest";
import {
  checkForAppUpdate,
  createUpdaterRuntimeConfig,
  installAppUpdate,
  type AvailableAppUpdate,
} from "../../src/lib/updater";

describe("updater", () => {
  it("treats the updater as disabled until the release build opts in", () => {
    expect(
      createUpdaterRuntimeConfig({
        VITE_AGENTFILES_ENABLE_UPDATER: "false",
      }),
    ).toEqual({ enabled: false });

    expect(
      createUpdaterRuntimeConfig({
        VITE_AGENTFILES_ENABLE_UPDATER: "true",
      }),
    ).toEqual({ enabled: true });
  });

  it("returns an unconfigured state when updater support is disabled", async () => {
    const check = vi.fn();
    const result = await checkForAppUpdate(
      { enabled: false },
      {
        check,
      },
    );

    expect(result).toEqual({ kind: "unconfigured" });
    expect(check).not.toHaveBeenCalled();
  });

  it("maps available and unavailable update checks into UI states", async () => {
    const available = await checkForAppUpdate(
      { enabled: true },
      {
        check: async () =>
          ({
            version: "0.2.0",
            currentVersion: "0.1.0",
            date: "2026-04-02T10:00:00.000Z",
            body: "Ship desktop migration polish.",
            downloadAndInstall: vi.fn(async () => undefined),
          }) as AvailableAppUpdate,
      },
    );
    const unavailable = await checkForAppUpdate(
      { enabled: true },
      {
        check: async () => null,
      },
    );

    expect(available).toMatchObject({
      kind: "available",
      version: "0.2.0",
      currentVersion: "0.1.0",
      notes: "Ship desktop migration polish.",
    });
    expect(unavailable).toEqual({ kind: "up-to-date" });
  });

  it("installs an update through the wrapped updater handle", async () => {
    const downloadAndInstall = vi.fn(async () => undefined);

    const result = await installAppUpdate(
      {
        enabled: true,
      },
      {
        version: "0.2.0",
        currentVersion: "0.1.0",
        downloadAndInstall,
      } as AvailableAppUpdate,
    );

    expect(downloadAndInstall).toHaveBeenCalled();
    expect(result).toEqual({
      kind: "installed",
      version: "0.2.0",
    });
  });
});
