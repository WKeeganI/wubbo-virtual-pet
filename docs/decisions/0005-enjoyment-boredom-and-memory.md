# 5. Personality shows through enjoyment, boredom and memory

- **Status:** accepted
- **Date:** 2026-12-03

## Context

After M3, personality barely changed what a pet did. Over three simulated days an average pet, a `lazy=1` pet and a `playful=1` pet spent almost exactly the same time on each activity, and all of them sat for about 57% of the time.

The reason: personality only multiplied the need benefit, and a pet only acts on a need when it gets low. When every need is fine the benefit of everything is close to zero, so a multiplier on it changes nothing, and sitting (free, on the spot) wins.

M4 also asks for memory and a favourite thing that emerges over a week, and for the facts of a Daily Digest.

## Decision

**Scoring** gains two terms (see `packages/brain/src/scoring.ts`):

```
score = need benefit × personality − side effects − opportunity − effort
        + enjoyment − boredom + jitter
```

- **Enjoyment** is _added_, not multiplied in, so it can motivate an action when no need is pressing: a playful pet plays because it likes playing. It comes from personality (`traitAffinity`) plus what the pet has learned to like, and is capped at `tuning.enjoyment` (0.04), below what a low need is worth. A starving pet still eats.
- **Boredom** grows with the _time_ recently spent on an action (not the number of times), fading with a 30-minute half-life. An hour of chatting bores a pet as much as twelve five-minute sits.
- **Free actions (sit, wander) cost no effort**, so a content, bored pet always has a cheap way to potter about instead of topping up full needs or napping.

**Memory** (`memory.ts`, `day.ts`):

- The pet remembers moments that felt like something: activities (relief from a pressing need plus enjoyment; boredom is left out so it doesn't become a lasting dislike), visitors' attention, and needs running low or out.
- Going to sleep ends the pet's day. It keeps the few moments that stand out (feeling × novelty, one of each kind) and forgets the rest.
- Each night, the like for each activity moves part of the way (25%) towards how it felt that day, and likes for things it didn't do fade a little. A favourite builds over several days instead of in one afternoon, and tastes can change.
- Memory and likes live in the pet's JSON state with fixed limits (see [ADR 4](0004-pet-state-as-json.md)). New fields have schema defaults, so older saves still load.

**Daily Digest**: the brain tallies the day (meals, sleep, time per activity, low needs, visitors) and emits the facts when the pet falls asleep. Code writes them up in plain sentences (`writeDigest`). The server stores them in their own table, since they accumulate indefinitely.

## Consequences

- Personalities now visibly differ (same seed, three days): curious wanders 48% of the time, lazy sits 50%, sociable chats 46%, tidy bathes 30%. Each grows the matching favourite within a week. Average pets tend to come to love the ball, their main source of relief when fun runs low.
- The starter world was retuned along the way: a proper sleep restores energy faster than napping, and wandering is a light pastime rather than the main source of fun.
- There is no day/night yet, so a pet can fall asleep (and get a digest) twice in one calendar day. Pages show each digest's time span rather than a day number. M7's day/night cycle should tie sleep to night.
- Tuning lives in `tuning.ts` and `starter-world.ts`. `pnpm brain:sim` prints each day's digest, memories and likes for checking changes.
