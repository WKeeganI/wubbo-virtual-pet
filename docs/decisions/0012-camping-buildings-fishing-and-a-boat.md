# 12. Camping, buildings, fishing and a boat

- **Status:** accepted
- **Date:** 2026-12-05

## Context

Too much of Wubbo's day was tied to fixed places: he had to walk to the house to nap or sleep, and to the shed to potter. The planet now has a town of cottages, a lake and plenty of room (ADR 11), and we want him to use it: go into any building, sleep wherever he ends up, fish, and take a little boat out.

## Decision

**The shed is gone.** The house stays, as one of the town's buildings.

**Sleep and naps happen on the spot.** Both are free actions done `here`. At bedtime he camps out wherever he is, with a sleeping bag and a campfire that burns down to embers by morning. Daytime naps are curled up where he stands. The bedtime rhythm (ADR 6) is unchanged, since it's keyed by the action ids `sleep` and `nap`.

**Any building can be entered.** Each cottage gets a door object just outside its front, with "having a look around a cottage". The house has the same action for itself. A cottage's obstacle kind is its door's id (`cottage-3`), which is how the 3D scene already pairs a building with its door. The pet is drawn just inside the doorway while it looks round.

**Fishing is a new kind of place: `lakeside`.** The world gains a list of open water (`waters`), and the brain keeps fixed spots round each shore. Like hiding spots, the pet picks one of the nearer ones it can reach.

**The boat** is an object moored at the shore facing town, with "rowing about on the lake". The brain walks the pet to the mooring; the web draws the boat rowing slowly round the lake with the pet in it. That's the same split as buildings, where the brain has the pet at the door and the web draws it inside.

**Some things cost effort that didn't before.** Going to an object always cost effort. Now an action can say so too (`costsEffort`), and naps and fishing do. Without it, a content pet napped 22% of the day and fished constantly, because nothing else could compete with a free option.

**Wubbo tires of and comes to like an activity, wherever he does it.** Boredom and likes are kept by activity (`activityOf("cottage-3.explore")` is `"explore"`), not by place. Otherwise ten cottages were ten fresh things to do, and a love of looking round them was split ten ways. Memories still record exactly where things happened. A decision also weighs only the two nearest objects of each kind: the nearest one wins on the walk anyway, and it saves a route search to every cottage at every decision.

**Saved pets** move into world version 10. Their likes are carried over by activity, and likes for things that are gone (the shed's pottering) are dropped, so the HUD can't show a favourite that no longer exists.

## Consequences

- **A simulated week** looks like this: about 10 hours exploring buildings, a few fishing trips and boat outings, about 14 naps (as when napping meant walking to the house), and the ball now and then.
- **Personalities** each find a clear love: playful pets fishing, curious ones exploring, sociable ones chatting, tidy ones the pond, foodies eating, and the example config's mildly playful Wubbo, rowing.
- **An average pet may take more than a week to pick a favourite.** A pet with no leanings at all spreads its fun across many more things now. The week tests use the example config's personality. Memory isn't retuned yet.
- **Simulating takes longer.** A week now takes about 0.9 s instead of 0.27 s: the lake is a long walk from town, and searches back from it are longer. That's nothing for the live pet, which decides every few minutes. A day's catch-up after downtime is about 0.13 s on a Mac, perhaps 2–3 s on a Pi 3. The brain tests take about 20 s.
- **Drawing:** buildings are each baked into about 2 draw calls (one vertex-coloured mesh, one for the windows), so they can be walked into. At home that's 56 draw calls against 45 before. There are far fewer triangles (80k against 459k), mostly because the long grass now keeps clear of cottage doors. The campfire's light is always in the scene and only dims, because adding and removing lights makes the renderer rebuild its shaders.
