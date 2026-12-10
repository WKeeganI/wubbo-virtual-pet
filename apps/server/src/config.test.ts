import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ConfigError, parseConfig, REPO_ROOT } from "./config.ts";

const at = "/home/wubbo/wubbo.config.yaml";

describe("parseConfig", () => {
  it("uses sensible defaults when there's no config file", () => {
    const config = parseConfig({ yaml: null, path: at, env: {} });
    expect(config.pet.name).toBe("Wubbo");
    expect(config.pet.personality).toEqual({});
    expect(config.pet.seed).toBeUndefined();
    expect(config.server).toEqual({ host: "127.0.0.1", port: 3000, behindCloudflare: false });
    expect(config.database.path).toBe("/home/wubbo/data/wubbo.db");
  });

  it("accepts the example config file in the repo", () => {
    const path = resolve(REPO_ROOT, "wubbo.config.example.yaml");
    const config = parseConfig({ yaml: readFileSync(path, "utf8"), path, env: {} });
    expect(config.pet.personality).toEqual({ playful: 0.5, lazy: -0.2 });
  });

  it("reads the pet's name and personality from the file", () => {
    const yaml = "pet:\n  name: Pebble\n  personality:\n    lazy: 1\n    playful: -0.5\n";
    const config = parseConfig({ yaml, path: at, env: {} });
    expect(config.pet.name).toBe("Pebble");
    expect(config.pet.personality).toEqual({ lazy: 1, playful: -0.5 });
  });

  it("an empty file is the same as no file", () => {
    expect(parseConfig({ yaml: "", path: at, env: {} })).toEqual(
      parseConfig({ yaml: null, path: at, env: {} }),
    );
  });

  it("environment variables win over the file", () => {
    const yaml = "server:\n  port: 4000\ndatabase:\n  path: pets.db\n";
    const config = parseConfig({
      yaml,
      path: at,
      env: {
        PORT: "8080",
        HOST: "0.0.0.0",
        WUBBO_DB: "/var/lib/wubbo/pet.db",
        WUBBO_BEHIND_CLOUDFLARE: "true",
      },
    });
    expect(config.server).toEqual({ host: "0.0.0.0", port: 8080, behindCloudflare: true });
    expect(config.database.path).toBe("/var/lib/wubbo/pet.db");
  });

  it("resolves a relative database path from the config file's folder", () => {
    const config = parseConfig({ yaml: "database:\n  path: ./db/pet.db\n", path: at, env: {} });
    expect(config.database.path).toBe("/home/wubbo/db/pet.db");
  });

  it("says which setting is wrong", () => {
    const yaml = "pet:\n  personality:\n    lazy: 5\n";
    expect(() => parseConfig({ yaml, path: at, env: {} })).toThrow(/personality\.lazy/);
  });

  it("rejects a setting it doesn't know, so a typo isn't silently ignored", () => {
    expect(() => parseConfig({ yaml: "pet:\n  nmae: Pebble\n", path: at, env: {} })).toThrow(
      ConfigError,
    );
  });

  it("rejects a PORT that isn't a port number", () => {
    expect(() => parseConfig({ yaml: null, path: at, env: { PORT: "lots" } })).toThrow(/PORT/);
  });

  it("rejects a WUBBO_BEHIND_CLOUDFLARE that isn't true or false", () => {
    expect(() =>
      parseConfig({ yaml: null, path: at, env: { WUBBO_BEHIND_CLOUDFLARE: "yes" } }),
    ).toThrow(/WUBBO_BEHIND_CLOUDFLARE/);
  });

  it("rejects a file that isn't YAML", () => {
    expect(() => parseConfig({ yaml: "pet: [unclosed", path: at, env: {} })).toThrow(
      /isn't valid YAML/,
    );
  });
});
