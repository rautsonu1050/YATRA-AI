import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const runtimeRoot =
  process.env.SITES_RUNTIME_ROOT || path.join(projectRoot, ".sites-runtime");

for (const dir of ["home", "npm-cache", "xdg-config", "tmp", "wrangler/logs"]) {
  mkdirSync(path.join(runtimeRoot, dir), { recursive: true });
}

const env = {
  ...process.env,
  SITES_ENV_READY: "1",
  SITES_PROJECT_ROOT: projectRoot,
  TMPDIR: path.join(runtimeRoot, "tmp"),
  WRANGLER_WRITE_LOGS: process.env.WRANGLER_WRITE_LOGS ?? "false",
  WRANGLER_LOG_PATH:
    process.env.WRANGLER_LOG_PATH ?? path.join(runtimeRoot, "wrangler", "logs"),
  MINIFLARE_REGISTRY_PATH:
    process.env.MINIFLARE_REGISTRY_PATH ??
    path.join(runtimeRoot, "wrangler", "registry"),
};

if (process.env.VERCEL === "1") {
  env.DEPLOY_TARGET ??= "vercel";
  env.NITRO_PRESET ??= "vercel";
}

const command = process.argv[2];
const extraArgs = process.argv.slice(3);

function runBin(binName, args) {
  const jsMap = {
    vite: path.join(projectRoot, "node_modules", "vite", "bin", "vite.js"),
    eslint: path.join(projectRoot, "node_modules", "eslint", "bin", "eslint.js"),
    "drizzle-kit": path.join(
      projectRoot,
      "node_modules",
      "drizzle-kit",
      "bin.cjs",
    ),
  };
  const entry = jsMap[binName];
  if (!entry) {
    console.error(`Unknown runner binary: ${binName}`);
    process.exit(64);
  }
  const result = spawnSync(process.execPath, [entry, ...args], {
    cwd: projectRoot,
    env,
    stdio: "inherit",
    timeout: command === "build" ? 180_000 : undefined,
  });
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

if (command === "build") {
  console.log(
    `Running Vite + vinext build (target: ${env.DEPLOY_TARGET ?? "cloudflare"})...`,
  );
  runBin("vite", ["build", ...extraArgs]);
} else if (command === "lint") {
  runBin("eslint", [".", ...extraArgs]);
} else if (command === "db:generate") {
  runBin("drizzle-kit", ["generate", ...extraArgs]);
} else {
  console.error("Usage: node scripts/run.mjs <build|lint|db:generate>");
  process.exit(64);
}
