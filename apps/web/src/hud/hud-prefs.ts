import { z } from "zod";

/** Which parts of the HUD are tucked away. Remembered per browser. */
export interface HudPrefs {
  /** Status card shows only the name, clock and what the pet is doing. */
  readonly statusMinimised: boolean;
  /** Log card shows only its title. */
  readonly logMinimised: boolean;
  /** The buttons bar shows only its fold button. */
  readonly controlsMinimised: boolean;
  /** The corner map is folded away to a small button. */
  readonly mapMinimised: boolean;
  /** The whole HUD is hidden, leaving just a button to bring it back. */
  readonly hidden: boolean;
}

export const HUD_PREFS_KEY = "wubbo.hud";

/** The parts of `Storage` used here, so tests can pass a plain object. */
export type PrefsStorage = Pick<Storage, "getItem" | "setItem">;

// Anything in localStorage could be old or hand-edited, so it's checked like any input.
// `.catch()` replaces a bad or missing value with the default instead of failing.
const savedSchema = z.object({
  statusMinimised: z.boolean().optional().catch(undefined),
  logMinimised: z.boolean().optional().catch(undefined),
  controlsMinimised: z.boolean().optional().catch(undefined),
  mapMinimised: z.boolean().optional().catch(undefined),
  hidden: z.boolean().optional().catch(undefined),
});

/** On a small screen both cards start minimised; everything else starts open. */
export function defaultHudPrefs(smallScreen: boolean): HudPrefs {
  // On a phone both cards start folded, so you can see where you're walking.
  return {
    statusMinimised: smallScreen,
    logMinimised: smallScreen,
    controlsMinimised: false,
    mapMinimised: false,
    hidden: false,
  };
}

export function loadHudPrefs(storage: PrefsStorage | null, smallScreen: boolean): HudPrefs {
  const defaults = defaultHudPrefs(smallScreen);
  try {
    const raw = storage?.getItem(HUD_PREFS_KEY);
    if (!raw) return defaults;
    const saved = savedSchema.safeParse(JSON.parse(raw));
    if (!saved.success) return defaults;
    return {
      statusMinimised: saved.data.statusMinimised ?? defaults.statusMinimised,
      logMinimised: saved.data.logMinimised ?? defaults.logMinimised,
      controlsMinimised: saved.data.controlsMinimised ?? defaults.controlsMinimised,
      mapMinimised: saved.data.mapMinimised ?? defaults.mapMinimised,
      hidden: saved.data.hidden ?? defaults.hidden,
    };
  } catch {
    // Unreadable JSON, or storage blocked (some private-browsing modes): use the defaults.
    return defaults;
  }
}

export function saveHudPrefs(storage: PrefsStorage | null, prefs: HudPrefs): void {
  try {
    storage?.setItem(HUD_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Storage full or blocked: the HUD still works, it just won't remember.
  }
}
