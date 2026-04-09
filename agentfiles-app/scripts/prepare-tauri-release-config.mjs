import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const defaultBaseConfigPath = path.resolve(projectRoot, "src-tauri", "tauri.conf.json");
const defaultOutputPath = path.resolve(
  projectRoot,
  "src-tauri",
  "tauri.release.conf.json",
);

export function parseUpdaterEndpoints(rawValue) {
  return String(rawValue ?? "")
    .split(/[\n,]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function createReleaseConfig(baseConfig, env) {
  const pubkey = String(env.TAURI_UPDATER_PUBKEY ?? "").trim();
  if (!pubkey) {
    throw new Error("TAURI_UPDATER_PUBKEY is required to prepare a release config.");
  }

  const endpoints = parseUpdaterEndpoints(env.TAURI_UPDATER_ENDPOINTS);
  if (endpoints.length === 0) {
    throw new Error("TAURI_UPDATER_ENDPOINTS is required to prepare a release config.");
  }

  const windowsInstallMode = String(
    env.TAURI_UPDATER_WINDOWS_INSTALL_MODE ?? "passive",
  ).trim();
  const dangerousInsecureTransportProtocol =
    String(env.TAURI_UPDATER_INSECURE ?? "").trim() === "true";

  return {
    ...baseConfig,
    bundle: {
      ...(baseConfig.bundle ?? {}),
      createUpdaterArtifacts: true,
    },
    plugins: {
      ...(baseConfig.plugins ?? {}),
      updater: {
        pubkey,
        endpoints,
        windows: {
          installMode: windowsInstallMode,
        },
        ...(dangerousInsecureTransportProtocol
          ? { dangerousInsecureTransportProtocol: true }
          : {}),
      },
    },
  };
}

async function prepareReleaseConfig() {
  const baseConfigPath = process.env.TAURI_BASE_CONFIG_PATH
    ? path.resolve(projectRoot, process.env.TAURI_BASE_CONFIG_PATH)
    : defaultBaseConfigPath;
  const outputPath = process.env.TAURI_RELEASE_CONFIG_OUTPUT
    ? path.resolve(projectRoot, process.env.TAURI_RELEASE_CONFIG_OUTPUT)
    : defaultOutputPath;

  const baseConfig = JSON.parse(await readFile(baseConfigPath, "utf8"));
  const releaseConfig = createReleaseConfig(baseConfig, process.env);

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(releaseConfig, null, 2)}\n`);

  process.stdout.write(`Prepared release config at ${outputPath}\n`);
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  prepareReleaseConfig().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
