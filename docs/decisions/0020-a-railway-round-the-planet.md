# 20. A railway round the planet

- **Status:** accepted
- **Date:** 2026-12-21

## Context

A visitor wished for "a train station in the town". One station with nowhere to go would only be another building to look round, so we wanted a line through every biome, with Wubbo riding it, and visitors too.

## Decision

**One loop, five stations:** Town, North Pole, Desert, Castle (deep forest) and Big Lake (beach), about 720 m of track. The track is a smooth curve through the stations, laid out last: whatever grows on the line or a platform, or has branches reaching over it, is cleared, the long grass is kept cut there, and nothing else moves. One rule says what is on the railway (`railwayCovers`), for the layout and the 3D scene alike. In this order no leg crosses a lake, and the town's station is where the line can leave between the cottages.

**One train, on a timetable.** It's a `Roaming`, like an animal's loop (ADR 19): legs from station to station, a stop at each. Where it is comes from the clock alone, so everyone sees it in the same place and nothing is saved or ticked. At 4 m/s with 40 s at each station, a loop takes 6.3 minutes. It only goes one way round.

The other choice was a train that appears when Wubbo rides, like his boat. That's simpler, but visitors would hardly ever see it, and couldn't ride it.

**Wubbo rides to where he's longing to be.** Each station offers one action, riding the train, and the brain fills in where to: the station in the biome he's exploring towards. It's timed from the timetable when he reaches the platform (the wait, then the ride), and he's at the other station when it's done. Wanderlust pulls rides as it does walks. It's one activity wherever it goes, so he can come to love trains.

**Visitors ride in their own browser.** By a train standing at a station, a button gets you on; you sit in the second carriage, looking round as you like, and can get off at any station, or jump off (Space, or the button) anywhere between. The server knows nothing about it.

**Between live updates** the browser advances the scene clock every frame. The train eases away from each platform and brakes into the next, with a slightly higher cruising speed to keep its arrival time. Each carriage faces along the line between its wheels so the camera turns gradually through bends.

**Directions are carried, not reused.** A compass bearing only holds where it's measured: near a pole, north swings right round within a few metres, and the first rails there were laid crooked. `bearingAlong` takes a direction from one spot to another.

## Consequences

- **How often:** over six simulated days, the mildly playful live Wubbo rides about twice a day, an average pet two or three times, a curious one about once (it likes to walk) and a lazy one nearly five times.
- **Bedtime needed a floor.** A lazy pet that rides instead of walking is still full of energy at midnight, and stayed up. Once it's properly bedtime, any pet is drawn to bed. And a nap only appeals when there's energy to get back.
- **Some rides are long.** Town to Big Lake goes nearly all the way round (about four and a half minutes); the other way would need a second train.
- **The train doesn't stop for anyone:** Wubbo, the animals and visitors can walk across the line, and it goes straight through them.
- **Saved pets** move into world version 21 (20 left branches and long grass in the way), and the train station wish is granted.
