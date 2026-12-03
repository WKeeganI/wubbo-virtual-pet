import {
  DEFAULT_TUNING,
  describeActivity,
  explainDecision,
  favourite,
  formatSimTime,
  hourOfDay,
  nightness,
  NEED_NAMES,
  type NeedName,
} from "@wubbo/brain";
import { isUsingObject, type DigestEntry } from "@wubbo/shared";
import { loadHudPrefs, saveHudPrefs, type HudPrefs, type PrefsStorage } from "./hud-prefs.ts";
import type { PetView } from "../pet-view.ts";
import { SPEEDS, type Speed } from "../sim/pet-sim.ts";

export interface HudHandlers {
  readonly onFeed: () => void;
  readonly onPat: () => void;
  readonly onThrowBall: () => void;
  readonly onDigest: () => void;
  /** Switch between watching from above and walking around. */
  readonly onToggleView: () => void;
  /** Go back to following the pet in bird's-eye view. */
  readonly onFollow: () => void;
  /** Leave out to hide the speed buttons (the server's pet runs in real time). */
  readonly onSpeed?: (speed: Speed) => void;
}

export interface Hud {
  /** Refreshes everything from the pet. Cheap enough to call every frame. */
  update(view: PetView): void;
  /** Small print in the corner (renderer, seed, connection). */
  setFooter(text: string): void;
  /** A short message under the buttons that fades after a few seconds. */
  notify(message: string, durationMs?: number): void;
  /** Shows which view the garden is in, so the button offers the other one. */
  setView(view: "birdseye" | "walk"): void;
  /** Shows the "Follow" button (named for the pet) while the view isn't following it. */
  setFollowOffer(petName: string | null): void;
  /**
   * Walking tucks both cards away (minimised) so you can see where you're going. They can
   * still be opened while walking; leaving walk mode puts them back as they were.
   */
  setWalking(walking: boolean): void;
  /** Opens the Daily Digest panel with these digests (newest first). */
  showDigests(petName: string, digests: readonly DigestEntry[]): void;
}

const NOTICE_MS = 4000;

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
      <p class="why"></p>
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
    <section class="card controls">
      <div class="actions">
        <button type="button" data-action="feed">🍎 Feed</button>
        <button type="button" data-action="pat">🤚 Pat</button>
        <button type="button" data-action="throw">⚽ Throw ball</button>
        <button type="button" data-action="digest">📰 Daily Digest</button>
        <button type="button" data-action="view" title="Switch view (V)">🚶 Walk</button>
        <button type="button" data-action="follow" title="Follow again (F)" hidden></button>
        <button type="button" data-action="hide-hud" title="Hide all this and just watch (H)">🙈 Hide</button>
      </div>
      ${
        handlers.onSpeed
          ? `<div class="speeds" role="group" aria-label="Speed">
        ${SPEEDS.map((s) => `<button type="button" data-speed="${s.toString()}">${speedLabel(s)}</button>`).join("")}
      </div>`
          : ""
      }
      <p class="notice" role="status"></p>
    </section>
    <footer class="footer"></footer>
    <button type="button" class="show-hud" data-action="show-hud" hidden title="Show the HUD again (H)">👀 Show</button>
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
  const why = find(root, ".why");
  const logList = find(root, ".log");
  const footer = find(root, ".footer");
  const notice = find(root, ".notice");
  const favouriteLine = find(root, ".favourite");
  const digestPanel = root.querySelector("dialog");
  if (!(digestPanel instanceof HTMLDialogElement)) throw new Error("HUD digest panel is missing");
  const digestList = find(root, ".digests");
  const digestHeading = find(root, "#digest-heading");
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  const throwButton = findButton(root, '[data-action="throw"]');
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

  find(root, '[data-action="feed"]').addEventListener("click", handlers.onFeed);
  find(root, '[data-action="pat"]').addEventListener("click", handlers.onPat);
  throwButton.addEventListener("click", handlers.onThrowBall);
  find(root, '[data-action="digest"]').addEventListener("click", handlers.onDigest);
  const viewButton = findButton(root, '[data-action="view"]');
  const followButton = findButton(root, '[data-action="follow"]');
  followButton.addEventListener("click", () => {
    followButton.blur();
    handlers.onFollow();
  });
  viewButton.addEventListener("click", () => {
    // Don't leave the button focused: in walk mode Space is jump, not "click this again".
    viewButton.blur();
    handlers.onToggleView();
  });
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
  const showButton = findButton(root, '[data-action="show-hud"]');

  function setToggle(button: HTMLButtonElement, minimised: boolean, what: string) {
    button.textContent = minimised ? "▸" : "▾";
    button.setAttribute("aria-expanded", String(!minimised));
    button.setAttribute("aria-label", `${minimised ? "Open" : "Minimise"} ${what}`);
    button.title = minimised ? `Open ${what}` : `Minimise ${what}`;
  }

  // While walking, the cards are minimised unless opened during this walk. Those choices
  // aren't saved: they last until you leave walk mode.
  let walking = false;
  let whileWalking: { status?: boolean; log?: boolean } = {};
  const statusMinimised = () => (walking ? (whileWalking.status ?? true) : prefs.statusMinimised);
  const logMinimised = () => (walking ? (whileWalking.log ?? true) : prefs.logMinimised);

  function applyPrefs() {
    statusDetails.hidden = statusMinimised();
    logDetails.hidden = logMinimised();
    setToggle(statusToggle, statusMinimised(), "the status card");
    setToggle(logToggle, logMinimised(), "the log");
    root.classList.toggle("hud-hidden", prefs.hidden);
    showButton.hidden = !prefs.hidden;
  }

  function changePrefs(change: Partial<HudPrefs>) {
    prefs = { ...prefs, ...change };
    saveHudPrefs(storage, prefs);
    applyPrefs();
  }

  statusToggle.addEventListener("click", () => {
    if (walking) {
      whileWalking = { ...whileWalking, status: !statusMinimised() };
      applyPrefs();
    } else {
      changePrefs({ statusMinimised: !prefs.statusMinimised });
    }
  });
  logToggle.addEventListener("click", () => {
    if (walking) {
      whileWalking = { ...whileWalking, log: !logMinimised() };
      applyPrefs();
    } else {
      changePrefs({ logMinimised: !prefs.logMinimised });
    }
  });
  find(root, '[data-action="hide-hud"]').addEventListener("click", () => {
    changePrefs({ hidden: true });
    showButton.focus();
  });
  showButton.addEventListener("click", () => {
    changePrefs({ hidden: false });
  });
  // "H" hides or shows everything and "V" switches view, unless the digest is open or a
  // modifier key is held.
  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || digestPanel.open) return;
    const key = event.key.toLowerCase();
    if (key === "h") changePrefs({ hidden: !prefs.hidden });
    if (key === "v") handlers.onToggleView();
    if (key === "f") handlers.onFollow();
  });
  applyPrefs();

  const { onSpeed } = handlers;
  for (const button of speedButtons) {
    button.addEventListener("click", () => {
      onSpeed?.(Number(button.dataset.speed) as Speed);
    });
  }

  let shownLog: PetView["log"] | null = null;

  return {
    update(view) {
      const { state } = view;
      name.textContent = state.name;
      clock.textContent = `${timeOfDayIcon(view.nowMs)} ${formatSimTime(view.nowMs)}`;
      activity.textContent = describeActivity(state);
      why.textContent = state.lastDecision ? `Why: ${explainDecision(state.lastDecision)}` : "";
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

      const playing = isUsingObject(state, "ball");
      throwButton.disabled = playing;
      throwButton.title = playing ? `${state.name} has the ball right now` : "";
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
            const text = document.createElement("p");
            text.textContent = digest.text;
            article.append(when, text);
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

    setWalking(isWalking) {
      walking = isWalking;
      whileWalking = {};
      applyPrefs();
    },

    setFollowOffer(petName) {
      const label = petName ? `📍 Follow ${petName}` : "";
      if (followButton.textContent !== label) followButton.textContent = label;
      followButton.hidden = petName === null;
    },

    setView(view) {
      viewButton.textContent = view === "walk" ? "🦅 Bird's eye" : "🚶 Walk";
    },
  };
}
