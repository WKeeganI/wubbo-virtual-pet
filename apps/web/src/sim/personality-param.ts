import { TRAIT_NAMES, type Personality, type TraitName } from "@wubbo/brain";

/**
 * `?local&personality=playful=0.5,lazy=-0.2`: a personality for the in-tab pet, written as in
 * `pnpm brain:sim`. Unknown traits and anything that isn't a number are ignored; values are
 * kept to -1…1. Nothing given: an average pet.
 */
export function parsePersonalityParam(text: string | null): Partial<Personality> {
  const traits: Partial<Record<TraitName, number>> = {};
  for (const pair of (text ?? "").split(",")) {
    const [trait, value] = pair.split("=");
    const amount = Number(value);
    if (!TRAIT_NAMES.includes(trait as TraitName) || !Number.isFinite(amount)) continue;
    traits[trait as TraitName] = Math.max(-1, Math.min(1, amount));
  }
  return traits;
}
