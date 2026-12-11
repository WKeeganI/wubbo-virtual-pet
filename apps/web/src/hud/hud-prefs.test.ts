import { describe, expect, it } from "vitest";
import {
  defaultHudPrefs,
  HUD_PREFS_KEY,
  loadHudPrefs,
  saveHudPrefs,
  type PrefsStorage,
} from "./hud-prefs.ts";

function memoryStorage(initial: Record<string, string> = {}): PrefsStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe("HUD preferences", () => {
  it("start with everything open on a big screen, and both cards folded on a small one", () => {
    expect(defaultHudPrefs(false)).toEqual({
      statusMinimised: false,
      logMinimised: false,
      controlsMinimised: false,
      mapMinimised: false,
      hidden: false,
    });
    expect(defaultHudPrefs(true).logMinimised).toBe(true);
    expect(defaultHudPrefs(true).statusMinimised).toBe(true);
  });

  it("are remembered between visits", () => {
    const storage = memoryStorage();
    const prefs = {
      statusMinimised: true,
      logMinimised: false,
      controlsMinimised: true,
      mapMinimised: true,
      hidden: true,
    };
    saveHudPrefs(storage, prefs);
    expect(loadHudPrefs(storage, true)).toEqual(prefs);
  });

  it("fall back to the defaults when what's saved is broken", () => {
    const broken = memoryStorage({ [HUD_PREFS_KEY]: "{not json" });
    expect(loadHudPrefs(broken, false)).toEqual(defaultHudPrefs(false));
  });

  it("keep the good parts of an odd saved value and default the rest", () => {
    const odd = memoryStorage({ [HUD_PREFS_KEY]: '{"hidden":true,"logMinimised":"yes"}' });
    expect(loadHudPrefs(odd, true)).toEqual({
      statusMinimised: true,
      logMinimised: true,
      controlsMinimised: false,
      mapMinimised: false,
      hidden: true,
    });
  });

  it("remember the buttons bar and the corner map folded on their own", () => {
    const storage = memoryStorage({ [HUD_PREFS_KEY]: '{"mapMinimised":true}' });
    const prefs = loadHudPrefs(storage, false);
    expect(prefs.mapMinimised).toBe(true);
    expect(prefs.controlsMinimised).toBe(false);
  });

  it("still work when storage is blocked", () => {
    const blocked: PrefsStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadHudPrefs(blocked, false)).toEqual(defaultHudPrefs(false));
    expect(() => {
      saveHudPrefs(blocked, defaultHudPrefs(false));
    }).not.toThrow();
  });
});
