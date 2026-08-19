import vinext from "vinext";
import { defineConfig } from "vite";

const PRODUCTION_DATABASE_ID =
  "9724a9f2-15b0-45c9-8b24-20895ce6338a";

const cloudflareConfig = {
  main: "./worker/index.ts",
  compatibility_flags: ["nodejs_compat"],
  workers_dev: true,
  preview_urls: false,
  d1_databases: [
    {
      binding: "DB",
      database_name: "track-your-hours-prod",
      database_id: PRODUCTION_DATABASE_ID,
      migrations_dir: "drizzle",
    },
  ],
  r2_buckets: [],
};

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  return {
    plugins: [
      vinext(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        config: cloudflareConfig,
      }),
    ],
  };
});
