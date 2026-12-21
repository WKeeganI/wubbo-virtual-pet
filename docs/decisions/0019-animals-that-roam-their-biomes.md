# 19. Animals that roam their biomes

- **Status:** accepted
- **Date:** 2026-12-21

## Context

We wanted animals in every biome (a cat in town, rabbits and deer in the forest, crabs on the beaches, lizards in the desert, penguins and a fox in the snow) that Wubbo reacts to by his personality and can come to like, as he likes anything else.

Three ways were weighed:

- **Fixed haunts:** each animal an object at a set spot (a cat's doorstep, a rabbit warren), drawn pottering about it. The smallest change, but an animal never leaves its spot.
- **Animals with a mind of their own:** each with its own position and state in the brain, ticked like the pet. Truly free, but much more code, a bigger save and more work every tick on the Pi, for something visitors would barely notice.
- **Roaming a fixed loop:** each group goes round a loop through its biome, and where it is comes from the clock alone.

## Decision

**Roaming a fixed loop.** Each group of animals is a world object with a `roams`: a loop of stops through its biome, each leg found round trees and rocks by the same route-finding as the pet's walks, kept inside the biome and out of the long grass. It walks each leg at its own pace and stops a while at each stop to graze or bask. `whereAt(roams, nowMs)` (roaming.ts) says where it is at any moment, the same in the brain and the 3D scene, so every visitor sees the deer in the same place, and nothing about the animals is saved or ticked.

**Meeting them at a stop.** To see them, the pet goes to the stop nearest where they are now (`meetingPoint`). The stops are fixed, so the way there can be remembered, as it is for any object. The scene has them trot over to meet it there, gather round it (the rabbits run rings round it), and wander back to their loop after.

**Laid out last.** The animals are laid out after the long grass, from a seed of their own, so not a tree, flower or patch of grass moved for them. 3 cats, 8 groups of rabbits, 5 of deer, 4 of crabs and of lizards, 3 of penguins and 3 foxes.

**Liked like anything else.** Each kind is one action with tags that please different personalities: stroking a cat (social), chasing the rabbits (play), watching the deer (explore, rest), looking for crabs (explore, play), sunbathing with the lizards (rest, explore), waddling about with the penguins (social, play) and making friends with a fox (social). Likes, boredom, memory and the Daily Digest work as they do for everything. The action ids are the sentence builder's words for them ("pet a cat", "look for crabs"), so suggestions about them work.

**Met when they're about.** Animals are only weighed within reach, never trekked to for company (the birds are for that), and a group spotted nearby pulls the pet over to see it a little (`sighting`, up to 0.02, fading to nothing 30 m off), so every personality meets them now and then.

## Consequences

- **How often:** over six simulated days, the mildly playful live Wubbo chases the rabbits about seven times a day and looks for crabs most days; a sociable pet shares its company between the birds, the cats and a fox; a curious one watches the deer and sunbathes with the lizards; an average or lazy pet meets an animal once or twice a day.
- **After the update,** the pet spots all seven kinds and is curious about the nearest group of each for three days: it'll go round the planet to see them.
- **An animal never strays from its loop,** and it doesn't run from the pet or follow it about. Truly free animals would need option 2.
- **The saved world** carries the loops: about 25 KB more.
- **Drawing:** each animal is one merged mesh, a draw each, a few to a group; only groups near you are drawn.
- **Saved pets** move into world version 19.
