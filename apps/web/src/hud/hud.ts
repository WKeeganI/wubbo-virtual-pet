import {
  describeActivity,
  explainDecision,
  formatSimTime,
  NEED_NAMES,
  type NeedName,
} from "@wubbo/brain";
import { isPlayingWithBall, SPEEDS, type PetSim, type Speed } from "../sim/pet-sim.ts";

export interface HudHandlers {
  readonly onFeed: () => void;
  readonly onPat: () => void;
  readonly onThrowBall: () => void;
  readonly onSpeed: (speed: Speed) => void;
}

export interface Hud {
  /** Refreshes everything from the simulation. Cheap enough to call every frame. */
  update(sim: PetSim): void;
  /** Small print in the corner (renderer, seed). */
  setFooter(text: string): void;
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
      <div class="title"><span class="name"></span><span class="clock"></span></div>
      <p class="activity"></p>
      <p class="why"></p>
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
    </section>
    <section class="card log-card">
      <h2>What's been happening</h2>
      <ol class="log"></ol>
    </section>
    <section class="card controls">
      <div class="actions">
        <button type="button" data-action="feed">🍎 Feed</button>
        <button type="button" data-action="pat">🤚 Pat</button>
        <button type="button" data-action="throw">⚽ Throw ball</button>
      </div>
      <div class="speeds" role="group" aria-label="Speed">
        ${SPEEDS.map((s) => `<button type="button" data-speed="${s.toString()}">${speedLabel(s)}</button>`).join("")}
      </div>
    </section>
    <footer class="footer"></footer>
  `;

  const name = find(root, ".name");
  const clock = find(root, ".clock");
  const activity = find(root, ".activity");
  const why = find(root, ".why");
  const logList = find(root, ".log");
  const footer = find(root, ".footer");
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
  for (const button of speedButtons) {
    button.addEventListener("click", () => {
      handlers.onSpeed(Number(button.dataset.speed) as Speed);
    });
  }

  let shownLog: PetSim["log"] | null = null;

  return {
    update(sim) {
      const { state } = sim;
      name.textContent = state.name;
      clock.textContent = formatSimTime(sim.nowMs);
      activity.textContent = describeActivity(state);
      why.textContent = state.lastDecision ? `Why: ${explainDecision(state.lastDecision)}` : "";

      for (const row of needRows) {
        const value = Math.round(state.needs[row.need]);
        row.fill.style.width = `${value.toString()}%`;
        row.fill.dataset.level = value > 60 ? "good" : value > 30 ? "okay" : "low";
        row.bar.setAttribute("aria-valuenow", value.toString());
        row.value.textContent = value.toString();
      }

      const playing = isPlayingWithBall(state);
      throwButton.disabled = playing;
      throwButton.title = playing ? `${state.name} has the ball right now` : "";
      for (const button of speedButtons) {
        button.setAttribute("aria-pressed", String(Number(button.dataset.speed) === sim.speed));
      }

      // The log array is replaced (never changed) when something happens, so a reference
      // check is enough to know when to redraw it.
      if (sim.log !== shownLog) {
        shownLog = sim.log;
        logList.replaceChildren(
          ...sim.log.map((line) => {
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
  };
}
