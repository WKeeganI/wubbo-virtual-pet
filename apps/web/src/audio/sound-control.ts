import { element } from "../hud/element.ts";
import { samplesFor, type Effect } from "./effects.ts";

/** One opt-in control per page. Create the browser's audio context only on a user gesture. */
export function createSoundControl() {
  const button = element("button", "sound-toggle");
  button.type = "button";
  button.setAttribute("aria-label", "Sound effects");
  let context: AudioContext | undefined;
  let enabled = false;
  const clips = new Map<Effect, AudioBuffer>();
  const active = new Set<AudioBufferSourceNode>();

  function stop() {
    for (const voice of active) voice.stop();
    active.clear();
  }

  function setEnabled(on: boolean) {
    enabled = on;
    button.setAttribute("aria-pressed", String(on));
    button.textContent = on ? "🔊 Sound" : "🔇 Sound";
    button.title = on ? "Mute sound effects" : "Turn on sound effects";
    if (!on) stop();
  }

  function play(effect: Effect, volume = 1) {
    if (!enabled || document.hidden || context?.state !== "running" || volume <= 0) return;
    let clip = clips.get(effect);
    if (!clip) {
      const samples = samplesFor(effect, context.sampleRate);
      clip = context.createBuffer(1, samples.length, context.sampleRate);
      clip.copyToChannel(samples, 0);
      clips.set(effect, clip);
    }
    // AudioBufferSourceNodes play once. The samples can be shared between all their voices.
    const voice = context.createBufferSource();
    voice.buffer = clip;
    voice.playbackRate.value = 0.94 + Math.random() * 0.12;
    const gain = context.createGain();
    gain.gain.value = volume;
    voice.connect(gain).connect(context.destination);
    active.add(voice);
    voice.onended = () => {
      active.delete(voice);
    };
    voice.start();
  }

  setEnabled(false);
  button.hidden = typeof AudioContext === "undefined";
  button.addEventListener("click", () => {
    button.blur();
    if (enabled) {
      setEnabled(false);
      return;
    }
    try {
      context ??= new AudioContext();
      setEnabled(true);
      void context.resume().catch(() => {
        setEnabled(false);
        button.title = "Sound unavailable. Try again";
      });
    } catch {
      setEnabled(false);
      button.disabled = true;
      button.title = "Sound unavailable in this browser";
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  return { button, play, stop };
}
