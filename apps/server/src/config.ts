import { traitNameSchema } from "@wubbo/shared";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

/** The repository root. Default paths hang off it, so the server works from any directory. */
export const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

export const DEFAULT_CONFIG_PATH = resolve(REPO_ROOT, "wubbo.config.yaml");

/*
 * wubbo.config.yaml (gitignored; copy wubbo.config.example.yaml). Every setting has a
 * default, so no file at all is fine too.
 *
 * `.prefault({})` means "if this section is missing, parse {} instead", which fills in the
 * defaults inside it. (Plain `.default({})` would use {} as-is and skip them.)
 */
const configSchema = z.strictObject({
  pet: z
    .strictObject({
      /** Used when the pet is created, and to rename it on a later start. */
      name: z.string().trim().min(1).max(24).default("Wubbo"),
      /** Traits from -1 to 1; any left out are average. */
      personality: z.partialRecord(traitNameSchema, z.number().min(-1).max(1)).default({}),
      /** Only used when the pet is created. Leave it out for a random one. */
      seed: z
        .int()
        .min(1)
        .max(2 ** 31 - 1)
        .optional(),
    })
    .prefault({}),
  server: z
    .strictObject({
      /** 127.0.0.1 is this computer only; 0.0.0.0 accepts connections from the network. */
      host: z.string().default("127.0.0.1"),
      port: z.int().min(1).max(65_535).default(3000),
      /**
       * True when visitors come through Cloudflare (the tunnel): then each visitor is told
       * apart by the address Cloudflare passes on, not the tunnel's own. Leave it off
       * otherwise, or anyone could claim to be anyone by sending that header.
       */
      behindCloudflare: z.boolean().default(false),
    })
    .prefault({}),
  database: z
    .strictObject({
      /** Relative paths are relative to the config file's folder (the repo root by default). */
      path: z.string().default("data/wubbo.db"),
    })
    .prefault({}),
});

export type Config = z.infer<typeof configSchema>;

export interface ConfigSource {
  /** The YAML text, or null when there's no config file. */
  readonly yaml: string | null;
  /** Where the file is (or would be): relative paths inside it are resolved from its folder. */
  readonly path: string;
  /** Environment variables. They win over the file. */
  readonly env: Readonly<Record<string, string | undefined>>;
}

export class ConfigError extends Error {
  override name = "ConfigError";
}

/**
 * Builds the config from the file and environment variables:
 * `PORT`, `HOST`, `WUBBO_DB` and `WUBBO_BEHIND_CLOUDFLARE` ("true" or "false") override the file. (`WUBBO_CONFIG` picks the file itself;
 * see main.ts.) Throws a ConfigError that says exactly which setting is wrong.
 */
export function parseConfig(source: ConfigSource): Config {
  let fromFile: unknown;
  try {
    fromFile = source.yaml === null ? {} : (parseYaml(source.yaml) ?? {});
  } catch (error) {
    throw new ConfigError(`${source.path} isn't valid YAML: ${String(error)}`);
  }

  const result = configSchema.safeParse(fromFile);
  if (!result.success) {
    throw new ConfigError(`${source.path} has a problem:\n${z.prettifyError(result.error)}`);
  }

  const { env } = source;
  const config = result.data;
  const port = env.PORT === undefined ? config.server.port : Number(env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new ConfigError(`PORT must be a whole number from 1 to 65535, not "${String(env.PORT)}"`);
  }
  const dbPath = env.WUBBO_DB ?? config.database.path;
  const cloudflare = env.WUBBO_BEHIND_CLOUDFLARE;
  if (cloudflare !== undefined && cloudflare !== "true" && cloudflare !== "false") {
    throw new ConfigError(`WUBBO_BEHIND_CLOUDFLARE must be "true" or "false", not "${cloudflare}"`);
  }

  return {
    ...config,
    server: {
      host: env.HOST ?? config.server.host,
      port,
      behindCloudflare:
        cloudflare === undefined ? config.server.behindCloudflare : cloudflare === "true",
    },
    database: {
      path:
        dbPath === ":memory:" || isAbsolute(dbPath)
          ? dbPath
          : resolve(dirname(source.path), dbPath),
    },
  };
}
