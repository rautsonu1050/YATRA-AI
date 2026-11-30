import vinext from "vinext";
import { defineConfig, type PluginOption } from "vite";
import { fileURLToPath } from "node:url";
import hostingConfig from "./.openai/hosting.json";
import { sites } from "./build/sites-vite-plugin";

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID =
  "00000000-0000-4000-8000-000000000000";

const { d1, r2 } = hostingConfig;

const deployTarget =
  process.env.DEPLOY_TARGET ??
  (process.env.VERCEL === "1" ? "vercel" : "cloudflare");

const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";

const localBindingConfig = {
  main: "./worker/index.ts",
  compatibility_flags: ["nodejs_compat"],
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: "site-creator-d1",
          database_id: SITE_CREATOR_PLACEHOLDER_DATABASE_ID,
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: "site-creator-r2",
        },
      ]
    : [],
};

export default defineConfig(async () => {
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  const plugins: PluginOption[] = [vinext()];

  if (deployTarget === "vercel") {
    const { nitro } = await import("nitro/vite");
    const cloudflareEnvShim = fileURLToPath(
      new URL("./src/server/cloudflare-env.ts", import.meta.url),
    );

    plugins.push(
      {
        name: "yatra:vercel-runtime-shim",
        configEnvironment(name) {
          if (name === "rsc" || name === "ssr") {
            return {
              resolve: {
                // Keep CSS packages non-external so Vite's postcss-import
                // resolves `@import "tailwindcss"` and `tw-animate-css`
                // inside RSC/SSR builds when Nitro disables vinext's noExternal: true.
                noExternal: ["tailwindcss", "tw-animate-css"],
              },
            };
          }
        },
      },
      nitro({
        preset: process.env.NITRO_PRESET ?? "vercel",
        vercel: {
          functions: {
            runtime: "nodejs24.x",
          },
        },
      }),
    );

    return {
      resolve: {
        alias: {
          "cloudflare:workers": cloudflareEnvShim,
        },
      },
      server: {
        host: "0.0.0.0",
        allowedHosts: ["terminal.local"],
        ...(isCodexSeatbeltSandbox
          ? { watch: { useFsEvents: false, usePolling: true } }
          : {}),
      },
      plugins,
    };
  }

  const { cloudflare } = await import("@cloudflare/vite-plugin");
  plugins.push(
    sites(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
      inspectorPort: false,
      config: localBindingConfig,
    }),
  );

  return {
    server: {
      host: "0.0.0.0",
      allowedHosts: ["terminal.local"],
      ...(isCodexSeatbeltSandbox
        ? { watch: { useFsEvents: false, usePolling: true } }
        : {}),
    },
    plugins,
  };
});
