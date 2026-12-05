# 14. Roaming, with no home

- **Status:** accepted
- **Date:** 2026-12-05

## Context

Wubbo was tied to home. The house, the bowl, the pond, the ball and the bird tree were all in one place, so every need pulled him back there, and the rest of a 628 m planet of biomes (ADR 11) went unvisited. We want him to explore a lot and not be stuck in one area.

## Decision

**No home.** The house is now just the first cottage (`cottage-0`), and the bowl, the pond and the bird tree are gone. He already sleeps wherever he is (ADR 12).

**He spawns what he needs.** When he decides to eat, play or wash, his bowl, his ball or his tub pops into being beside him. These are free actions done on the spot ("eating from its bowl", "playing with its ball", "having a bath in its tub"), and the web draws the prop with a quick grow-in (`props.ts`). The odd scenes this makes (a bath in the middle of the desert) are part of the fun.

**The wild is still worth going to.** Berry bushes and cactus fruit (food), springs, hot springs and an oasis (washing), swimming in the lake, and bird trees (company) are scattered through every biome. The snow and the desert have few, so they're proper trips. Each wild thing is a little nicer than what he spawns: a berry bush is more filling than his bowl, and a spring more fun than his tub. So he goes to one when it's near. Company still comes only from bird trees and visitors.

**A pull to explore.** A new free action, "setting off to explore" (`where: "afar"`), heads 25–40 m away, to whichever of a few spots is furthest from where he's been lately. To know that, each recent choice now records where it happened (`at`, optional, in the saved `recent` list). That's what keeps him moving into new country rather than circling one spot.

**Thinking about what's in reach, quickly.** With about 75 things spread over the planet, a decision weighs only the two nearest of each kind within 60 m. Beyond that it keeps just the nearest thing for each need (food, washing, company, rest), so he can never be stranded without food, but it doesn't think about far-off fun like the boat. The route finder doesn't search beyond 80 m: it estimates the walk, as it already did when a search gave up. Without these limits a simulated week took 16–30 s; with them, about 1.5 s.

**A visitor's ball throw** no longer moves anything in the world: his ball pops up, flies from you and lands near him, and he gets a moment of fun ("caught its ball"). Only the thrower sees the throw. It waits if he's already playing with it.

**Tests check reachability exactly.** `reachableFrom(world, from)` flood-fills the walkable ground once, so a test can confirm that every one of the 75 things can be walked to, however far. Searching every pair, as before, took over a minute and gave up far off.

## Consequences

- **Where he goes:** over a simulated week the example config's Wubbo spends time in the forest, on the beach, in the snow, in town and now and then the desert, and gets 180–290 m from where he started. An average pet stays nearer the middle, mostly in the forest and town.
- **Hiding:** a mildly playful pet spends a lot of time hiding in long grass (about 55–60 hours a week). That was already true before this change; it's a tuning question for later.
- **Long walks:** walks beyond 80 m head straight for the target and re-plan as he gets nearer, which can mean brushing through a tree on a long trip. Long trips are rare, since needs are met nearby.
- **Saved pets** move into world version 11 with their likes, which are kept by activity.
- **Ideas this opens up:** things he makes and leaves in the world (paintings, a house he builds: M6), animals in each biome, and his looks changing over time. They're listed in the plan.
