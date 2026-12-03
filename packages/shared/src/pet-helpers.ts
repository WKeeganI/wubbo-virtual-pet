import type { PetState } from "@wubbo/brain";

/** Whether the pet is on its way to, or busy with, an object (e.g. it has the ball). */
export function isUsingObject(state: PetState, objectId: string): boolean {
  return state.activity.kind !== "idle" && state.activity.commitment.objectId === objectId;
}
