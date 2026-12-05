# 13. Landing from space, and flying

- **Status:** accepted
- **Date:** 2026-12-05

## Context

ADR 10 made walking the only view: visitors start next to Wubbo, and the drawing budget goes on detail near you. With a 628 m planet of biomes (ADR 11), two things were missing: seeing the whole little world at a glance, and getting round it faster than walking.

## Decision

**Every visit starts in space.** The camera circles the planet's centre, looking down at Wubbo's side, and the planet turns slowly. Dragging spins it. A card shows "Wubbo's planet", what he's doing, and a **Visit Wubbo** button (Enter works too). Pressing it swoops the camera down along an eased path into first person next to Wubbo, in under 3 seconds. A pink pin floats over him while you're up there.

- The camera's distance depends on the screen's shape, so the whole planet fits a wide screen or a tall phone (`orbit.ts`, tested).
- The scene keeps your landing spot at the top of the planet, so circling the centre from above keeps it in view, and the straight swoop down never passes through the planet (also tested).
- **Less detail from space comes mostly for free.** Grass and flowers are already left out beyond a distance, and shadows only cover the area round you. The trees and buildings stay, as the cheap batches they already are, because they're what make the biomes readable from up there.
- The fog and the camera's far limit open out with height and close back to the walking ones (30–85 m, 150 m) as you land.
- Walking controls ignore input until you've landed. The HUD is hidden while you're up there.

**Flying.** The **Fly** button or G toggles it. There's no gravity while flying: Space climbs, Q or C sinks, and you fly at 9 m/s, or 18 m/s with Shift. The ceiling is 30 m, high enough to see the land and still under the fog. You float over anything lower than you and bump into anything taller. Turn it off and you drift down, because falling is capped at 7 m/s, so it's never a crash. On a touch screen, climb and sink buttons appear while flying. It's all in the pure movement code, with tests, like walking.

## Also in this change

- **The page is never a blank sky.** It says "Finding Wubbo…" from the first moment. If the server can't be reached (not running, restarting), it says so in the middle of the screen, with what to do. It keeps retrying every 3 s and carries on by itself once the server answers. A closed connection fails at once instead of after an 8 s timeout. Only an out-of-date page gives up, since a reload fixes that.
- **Saved worlds are checked by layout, not just by version number.** A server that restarted mid-edit had saved a world with the new version number but the old layout: cottages with no doors, which the web doesn't draw as buildings, so only the house showed. The server now compares the saved world's layout with what the code would build (`layoutSignature`, which ignores where the ball was thrown). It moves the pet into the current world whenever they differ, keeping its memories and likes.
- **Wubbo isn't drawn inside things he's finished with.** The brain leaves him at an object's middle after using it, which drew him inside the bird tree's trunk. He's now drawn at the same standing-back distance he used it from. When where he's drawn jumps (stepping through a door), he glides there quickly instead of popping.

## Consequences

- The first screen draws half the planet: about 60 draw calls and 264k triangles at 60 fps on a Mac. That's more than walking, but it's one screen, and the swoop brings it back to the walking budget.
- Walking is still the only way to be on the planet. Space is a way in, not a second view to switch to (you can't go back up yet).
- Flying makes the far biomes a short trip: about 30 s to the desert at full speed.
