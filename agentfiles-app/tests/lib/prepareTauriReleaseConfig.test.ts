import { describe, expect, it } from "vitest";
import {
  createReleaseConfig,
  parseUpdaterEndpoints,
} from "../../scripts/prepare-tauri-release-config.mjs";

describe("prepare-tauri-release-config", () => {
  it("merges updater settings into the base tauri config", () => {
    const config = createReleaseConfig(
      {
        productName: "AgentFiles",
        bundle: {
          active: true,
          targets: "all",
        },
      },
      {
        TAURI_UPDATER_PUBKEY: "test-pubkey",
        TAURI_UPDATER_ENDPOINTS:
          "https://downloads.example.com/latest.json, https://fallback.example.com/latest.json",
        TAURI_UPDATER_WINDOWS_INSTALL_MODE: "passive",
      },
    );

    expect(config.bundle).toMatchObject({
      active: true,
      targets: "all",
      createUpdaterArtifacts: true,
    });
    expect(config.plugins?.updater).toEqual({
      pubkey: "test-pubkey",
      endpoints: [
        "https://downloads.example.com/latest.json",
        "https://fallback.example.com/latest.json",
      ],
      windows: {
        installMode: "passive",
      },
    });
  });

  it("parses newline-delimited endpoints and rejects missing updater secrets", () => {
    expect(
      parseUpdaterEndpoints(
        "https://downloads.example.com/latest.json\nhttps://fallback.example.com/latest.json",
      ),
    ).toEqual([
      "https://downloads.example.com/latest.json",
      "https://fallback.example.com/latest.json",
    ]);

    expect(() =>
      createReleaseConfig(
        {
          productName: "AgentFiles",
        },
        {
          TAURI_UPDATER_PUBKEY: "",
          TAURI_UPDATER_ENDPOINTS: "",
        },
      ),
    ).toThrow("TAURI_UPDATER_PUBKEY");
  });
});
