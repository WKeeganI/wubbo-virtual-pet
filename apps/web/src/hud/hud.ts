import {
  asleep,
  DEFAULT_TUNING,
  describeActivity,
  digestStory,
  favourite,
  formatSimTime,
  hourOfDay,
  nightness,
  NEED_NAMES,
  weatherAt,
  type NeedName,
  type Weather,
  type Said,
} from "@wubbo/brain";
import type { DigestEntry, Letter, WishBoard } from "@wubbo/shared";
import { createSayPanel } from "./say-panel.ts";
import { createSoundControl } from "../audio/sound-control.ts";
import type { Effect } from "../audio/effects.ts";
import { loadHudPrefs, saveHudPrefs, type HudPrefs, type PrefsStorage } from "./hud-prefs.ts";
import type { PetView, SayOutcome } from "../pet-view.ts";
import { SPEEDS, type Speed } from "../sim/pet-sim.ts";

export interface HudHandlers {
  readonly onFeed: () => void;
  readonly onPat: () => void;
  readonly onDigest: () => void;
  /** A visitor says something to the pet: resolves to its reply, or why not. */
  readonly onSay: (said: Said) => Promise<SayOutcome>;
  /** What visitors said lately, and the pet's replies, newest first. */
  readonly onMailbag: () => Promise<readonly Letter[]>;
  readonly onWishes: () => Promise<WishBoard>;
  /** Take me to the pet: a few steps from it, facing it. */
  readonly onFindPet: () => void;
  /** Start or stop flying. */
  readonly onFly: () => void;
  /** While flying on a touch screen: hold to climb (1) or sink (-1), let go for 0. */
  readonly onRise: (rise: number) => void;
  /** Get on the train (standing by it at a station), or off it (when it's standing at one). */
  readonly onTrain: () => void;
  /** Leave out to hide the speed buttons (the server's pet runs in real time). */
  readonly onSpeed?: (speed: Speed) => void;
}

export interface Hud {
  playSound(effect: Effect, volume: number): void;
  /** Refreshes everything from the pet. Cheap enough to call every frame. */
  update(view: PetView): void;
  /** Small print in the corner (renderer, seed, connection). */
  setFooter(text: string): void;
  /** A short message under the buttons that fades after a few seconds. */
  notify(message: string, durationMs?: number): void;
  /** Opens the Daily Digest panel with these digests (newest first). */
  showDigests(petName: string, digests: readonly DigestEntry[]): void;
  /** Whether you're flying, for the Fly button (and the climb and sink buttons on a phone). */
  setFlying(flying: boolean): void;
  /**
   * What you can do about the train, for its button: get on, get off at a station, jump off
   * between them, or nothing (nowhere near it: the button's hidden).
   */
  setTrain(can: "board" | "alight" | "jump" | null): void;
  /** Where the corner map goes: beside its own fold button, so it can be tucked away. */
  readonly mapBox: HTMLElement;
}

const NOTICE_MS = 4000;

/** A little picture of the weather where the pet is, for the clock: nothing when it's fine. */
function weatherIcon(weather: Weather): string {
  if (weather.falling === "rain") return "🌧️";
  if (weather.falling === "snow") return "🌨️";
  return weather.clouds > 0.6 ? "☁️" : "";
}

/** A little picture of the time of day for the clock, matching the sky in the garden. */
function timeOfDayIcon(nowMs: number): string {
  if (nightness(nowMs, DEFAULT_TUNING) >= 0.75) return "🌙";
  const hour = hourOfDay(nowMs);
  if (hour < 7.5) return "🌅";
  if (hour >= 18) return "🌇";
  return "☀️";
}

const NEED_LABELS: Readonly<Record<NeedName, string>> = {
  hunger: "Hunger",
  energy: "Energy",
  fun: "Fun",
  social: "Social",
  hygiene: "Hygiene",
};

const speedLabel = (speed: Speed) => (speed === 0 ? "Pause" : `${speed.toString()}×`);

/** Looks up an element the HUD itself created; a missing one is a bug in this file. */
function find(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector(selector);
  // `instanceof` narrows the type at runtime, so no unchecked cast is needed.
  if (!(element instanceof HTMLElement)) throw new Error(`HUD element ${selector} is missing`);
  return element;
}

function findButton(root: ParentNode, selector: string): HTMLButtonElement {
  const element = find(root, selector);
  if (!(element instanceof HTMLButtonElement)) throw new Error(`${selector} isn't a button`);
  return element;
}

/**
 * The plain HTML overlay on top of the 3D canvas. All text from the simulation goes in via
 * `textContent`, never `innerHTML`, so a pet name from the URL can't inject markup.
 */
export function createHud(root: HTMLElement, handlers: HudHandlers): Hud {
  root.innerHTML = `
    <section class="card status" aria-live="polite">
      <div class="title">
        <span class="name"></span>
        <span class="title-end">
          <span class="clock"></span>
          <button type="button" class="minimise" data-minimise="status" aria-controls="status-details"></button>
        </span>
      </div>
      <p class="activity"></p>
      <div class="details" id="status-details">
      <p class="favourite" hidden></p>
      <ul class="needs">
        ${NEED_NAMES.map(
          (need) => `
          <li class="need" data-need="${need}">
            <span class="label">${NEED_LABELS[need]}</span>
            <span class="bar" role="progressbar" aria-label="${NEED_LABELS[need]}" aria-valuemin="0" aria-valuemax="100"><span class="fill"></span></span>
            <span class="value"></span>
          </li>`,
        ).join("")}
      </ul>
      </div>
    </section>
    <section class="card log-card">
      <div class="card-head">
        <h2>What's been happening</h2>
        <button type="button" class="minimise" data-minimise="log" aria-controls="log-details"></button>
      </div>
      <ol class="log" id="log-details"></ol>
    </section>
    <div class="minimap-box" id="minimap-box">
      <button type="button" class="minimise map-toggle" data-minimise="map" aria-controls="minimap-box"></button>
    </div>
    <section class="card controls">
      <button type="button" class="minimise" data-minimise="controls" aria-controls="controls-details"></button>
      <div class="controls-body" id="controls-details">
      <div class="actions">
        <button type="button" data-action="feed">🍎 Feed</button>
        <button type="button" data-action="pat">🤚 Pat</button>
        <button type="button" data-action="say">💬 Say something</button>
        <button type="button" data-action="digest">📰 Daily Digest</button>
        <button type="button" data-action="find" title="Take me to the pet (F)">📍 Find</button>
        <button type="button" data-action="fly" title="Fly (G): Space to climb, Q or C to sink">🪽 Fly</button>
        <button type="button" data-action="train" hidden>🚂 Ride the train</button>
      </div>
      ${
        handlers.onSpeed
          ? `<div class="speeds" role="group" aria-label="Speed">
        ${SPEEDS.map((s) => `<button type="button" data-speed="${s.toString()}">${speedLabel(s)}</button>`).join("")}
      </div>`
          : ""
      }
      </div>
      <p class="notice" role="status"></p>
    </section>
    <footer class="footer"></footer>
    <button type="button" class="show-hud" data-action="show-hud" hidden title="Show the HUD again (H)">👀 Show</button>
    <div class="fly-pad" hidden>
      <button type="button" data-action="climb" aria-label="Climb">▲</button>
      <button type="button" data-action="sink" aria-label="Sink">▼</button>
    </div>
    <dialog class="card digest-panel" aria-labelledby="digest-heading">
      <header>
        <h2 id="digest-heading">Daily Digest</h2>
        <button type="button" data-action="close-digest" aria-label="Close">✕</button>
      </header>
      <div class="digests"></div>
    </dialog>
  `;

  const name = find(root, ".name");
  const clock = find(root, ".clock");
  const activity = find(root, ".activity");
  const logList = find(root, ".log");
  const footer = find(root, ".footer");
  const notice = find(root, ".notice");
  const favouriteLine = find(root, ".favourite");
  const digestPanel = root.querySelector("dialog");
  if (!(digestPanel instanceof HTMLDialogElement)) throw new Error("HUD digest panel is missing");
  const digestList = find(root, ".digests");
  const digestHeading = find(root, "#digest-heading");
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  const needRows = NEED_NAMES.map((need) => {
    const row = find(root, `[data-need="${need}"]`);
    return {
      need,
      bar: find(row, ".bar"),
      fill: find(row, ".fill"),
      value: find(row, ".value"),
    };
  });
  const speedButtons = [...root.querySelectorAll<HTMLButtonElement>("[data-speed]")];

  const feedButton = findButton(root, '[data-action="feed"]');
  const patButton = findButton(root, '[data-action="pat"]');
  const sound = createSoundControl();
  find(root, ".actions").append(sound.button);
  feedButton.addEventListener("click", handlers.onFeed);
  patButton.addEventListener("click", handlers.onPat);
  find(root, '[data-action="digest"]').addEventListener("click", handlers.onDigest);
  // Made after the digest panel is found above (it's the HUD's first <dialog>).
  const sayPanel = createSayPanel(root, handlers.onSay, handlers.onMailbag, handlers.onWishes);
  find(root, '[data-action="say"]').addEventListener("click", () => {
    sayPanel.open(name.textContent);
  });
  const findButtonEl = findButton(root, '[data-action="find"]');
  findButtonEl.addEventListener("click", () => {
    // Don't leave the button focused: Space is jump, not "click this again".
    findButtonEl.blur();
    handlers.onFindPet();
  });
  // Flying. Like Find, the button doesn't keep focus: Space climbs, it shouldn't click it.
  const flyButton = findButton(root, '[data-action="fly"]');
  flyButton.addEventListener("click", () => {
    flyButton.blur();
    handlers.onFly();
  });
  // The train: on or off. Like Fly, it doesn't keep focus.
  const trainButton = findButton(root, '[data-action="train"]');
  trainButton.addEventListener("click", () => {
    trainButton.blur();
    handlers.onTrain();
  });
  let shownTrain: "board" | "alight" | "jump" | null | undefined;
  const flyPad = find(root, ".fly-pad");
  const touchScreen = window.matchMedia("(pointer: coarse)").matches;
  // Climb and sink while held down (a press can end by lifting, sliding off, or the system
  // taking the touch).
  for (const [action, rise] of [
    ["climb", 1],
    ["sink", -1],
  ] as const) {
    const button = findButton(root, `[data-action="${action}"]`);
    button.addEventListener("pointerdown", () => {
      handlers.onRise(rise);
    });
    for (const end of ["pointerup", "pointerleave", "pointercancel"] as const) {
      button.addEventListener(end, () => {
        handlers.onRise(0);
      });
    }
  }
  let shownFlying: boolean | null = null;

  find(root, '[data-action="close-digest"]').addEventListener("click", () => {
    digestPanel.close();
  });
  // Minimising and hiding. Choices are remembered in this browser (localStorage). Reading
  // localStorage can itself throw when storage is blocked, hence the try.
  const storage: PrefsStorage | null = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();
  const smallScreen = window.matchMedia("(max-width: 760px)").matches;
  let prefs: HudPrefs = loadHudPrefs(storage, smallScreen);
  const statusDetails = find(root, "#status-details");
  const logDetails = find(root, "#log-details");
  const statusToggle = findButton(root, '[data-minimise="status"]');
  const logToggle = findButton(root, '[data-minimise="log"]');
  const controlsDetails = find(root, "#controls-details");
  const controlsToggle = findButton(root, '[data-minimise="controls"]');
  const mapBox = find(root, "#minimap-box");
  const mapToggle = findButton(root, '[data-minimise="map"]');
  const showButton = findButton(root, '[data-action="show-hud"]');

  function setToggle(button: HTMLButtonElement, minimised: boolean, what: string) {
    button.textContent = minimised ? "▸" : "▾";
    button.setAttribute("aria-expanded", String(!minimised));
    button.setAttribute("aria-label", `${minimised ? "Open" : "Minimise"} ${what}`);
    button.title = minimised ? `Open ${what}` : `Minimise ${what}`;
  }

  const statusMinimised = () => prefs.statusMinimised;
  const logMinimised = () => prefs.logMinimised;

  function applyPrefs() {
    statusDetails.hidden = statusMinimised();
    logDetails.hidden = logMinimised();
    setToggle(statusToggle, statusMinimised(), "the status card");
    setToggle(logToggle, logMinimised(), "the log");
    controlsDetails.hidden = prefs.controlsMinimised;
    setToggle(controlsToggle, prefs.controlsMinimised, "the buttons");
    mapBox.classList.toggle("folded", prefs.mapMinimised);
    setToggle(mapToggle, prefs.mapMinimised, "the map");
    // Folded, the map's button is a little map to open it again.
    if (prefs.mapMinimised) mapToggle.textContent = "🗺️";
    root.classList.toggle("hud-hidden", prefs.hidden);
    showButton.hidden = !prefs.hidden;
  }

  function changePrefs(change: Partial<HudPrefs>) {
    prefs = { ...prefs, ...change };
    saveHudPrefs(storage, prefs);
    applyPrefs();
  }

  statusToggle.addEventListener("click", () => {
    changePrefs({ statusMinimised: !prefs.statusMinimised });
  });
  logToggle.addEventListener("click", () => {
    changePrefs({ logMinimised: !prefs.logMinimised });
  });
  controlsToggle.addEventListener("click", () => {
    changePrefs({ controlsMinimised: !prefs.controlsMinimised });
  });
  mapToggle.addEventListener("click", () => {
    changePrefs({ mapMinimised: !prefs.mapMinimised });
  });
  showButton.addEventListener("click", () => {
    changePrefs({ hidden: false });
  });
  // "H" hides or shows everything and "F" takes you to the pet, unless the digest is open or
  // a modifier key is held.
  window.addEventListener("keydown", (event) => {
    // Not while a panel's open: its keys are for typing (searching for a word, say).
    const panelOpen = root.querySelector("dialog[open]") !== null;
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || panelOpen) return;
    const key = event.key.toLowerCase();
    if (key === "h") changePrefs({ hidden: !prefs.hidden });
    if (key === "f") handlers.onFindPet();
  });
  applyPrefs();

  const { onSpeed } = handlers;
  for (const button of speedButtons) {
    button.addEventListener("click", () => {
      if (button.dataset.speed === "0") sound.stop();
      onSpeed?.(Number(button.dataset.speed) as Speed);
    });
  }

  let shownLog: PetView["log"] | null = null;

  return {
    mapBox,
    playSound: sound.play,
    update(view) {
      const { state } = view;
      name.textContent = state.name;
      const findLabel = `📍 Find ${state.name}`;
      if (findButtonEl.textContent !== findLabel) findButtonEl.textContent = findLabel;
      const sky = weatherIcon(weatherAt(view.world, state.position, view.nowMs));
      clock.textContent = `${timeOfDayIcon(view.nowMs)}${sky} ${formatSimTime(view.nowMs)}`;
      activity.textContent = describeActivity(state);
      // Asleep for the night, visitors leave it be: no snacks or pats till morning.
      const sleeping = asleep(state) === "night";
      const sleepingTitle = sleeping ? `${state.name} is asleep for the night` : "";
      for (const button of [feedButton, patButton]) {
        button.disabled = sleeping;
        button.title = sleepingTitle;
      }
      const loves = favourite(state.memory, DEFAULT_TUNING);
      favouriteLine.hidden = loves === null;
      favouriteLine.textContent = loves ? `♥ Favourite thing: ${loves.label}` : "";

      for (const row of needRows) {
        const value = Math.round(state.needs[row.need]);
        row.fill.style.width = `${value.toString()}%`;
        row.fill.dataset.level = value > 60 ? "good" : value > 30 ? "okay" : "low";
        row.bar.setAttribute("aria-valuenow", value.toString());
        row.value.textContent = value.toString();
      }

      for (const button of speedButtons) {
        button.setAttribute("aria-pressed", String(Number(button.dataset.speed) === view.speed));
      }

      // The log array is replaced (never changed) when something happens, so a reference
      // check is enough to know when to redraw it.
      if (view.log !== shownLog) {
        shownLog = view.log;
        logList.replaceChildren(
          ...view.log.map((line) => {
            const item = document.createElement("li");
            const time = document.createElement("time");
            time.textContent = formatSimTime(line.atMs).slice(-5);
            item.append(time, ` ${line.text}`);
            return item;
          }),
        );
      }
    },

    setFooter(text) {
      footer.textContent = text;
    },

    setFlying(flying) {
      if (flying === shownFlying) return;
      shownFlying = flying;
      flyButton.textContent = flying ? "🛬 Land" : "🪽 Fly";
      flyButton.setAttribute("aria-pressed", String(flying));
      flyPad.hidden = !(flying && touchScreen);
      if (!flying) handlers.onRise(0);
    },

    setTrain(can) {
      if (can === shownTrain) return;
      shownTrain = can;
      trainButton.hidden = can === null;
      trainButton.textContent =
        can === "alight" ? "🚉 Get off here" : can === "jump" ? "🦘 Jump off" : "🚂 Ride the train";
    },

    showDigests(petName, digests) {
      digestHeading.textContent = `${petName}'s Daily Digest`;
      if (digests.length === 0) {
        const empty = document.createElement("p");
        empty.className = "muted";
        empty.textContent = `Nothing yet. ${petName}'s first digest arrives when it next goes to sleep.`;
        digestList.replaceChildren(empty);
      } else {
        digestList.replaceChildren(
          ...digests.map((digest) => {
            const article = document.createElement("article");
            const when = document.createElement("h3");
            const time = (ms: number) => formatSimTime(ms).slice(-5);
            const span = `${time(digest.facts.fromMs)} – ${time(digest.facts.toMs)}`;
            when.textContent =
              digest.facts.day > 0 ? `Day ${digest.facts.day.toString()} · ${span}` : span;
            // The story, from the day's facts: a headline, its notable lines, and the numbers.
            const story = digestStory(digest.facts, petName);
            const headline = document.createElement("p");
            headline.className = "digest-headline";
            headline.textContent = story.headline;
            const lines = document.createElement("ul");
            lines.className = "digest-lines";
            for (const line of story.lines) {
              const item = document.createElement("li");
              const emoji = document.createElement("span");
              emoji.className = "digest-emoji";
              emoji.setAttribute("aria-hidden", "true");
              emoji.textContent = line.emoji;
              item.append(emoji, line.text);
              lines.append(item);
            }
            // <details> ≈ a built-in collapsible section: closed until you click its summary.
            const more = document.createElement("details");
            const summary = document.createElement("summary");
            summary.textContent = "More";
            const numbers = document.createElement("p");
            numbers.textContent = story.details.join(" ");
            more.append(summary, numbers);
            article.append(when, headline, lines, more);
            return article;
          }),
        );
      }
      // showModal(): the browser's own dialog handles focus, Escape and the backdrop.
      if (!digestPanel.open) digestPanel.showModal();
    },

    notify(message, durationMs = NOTICE_MS) {
      notice.textContent = message;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        notice.textContent = "";
      }, durationMs);
    },
  };
}
