# 17. Exploring biome by biome

- **Status:** accepted
- **Date:** 2026-12-10

## Context

Wubbo still spent a lot of time in town. A two-week simulation of a pet with no leanings put him there for 14–16% of his waking hours, and 20–40% on many days, though the town is about 3% of the planet. He hardly ever reached the lake or the desert, which covers about a fifth of the planet. The live Wubbo is mildly playful (the example config), and he did worse: town 13–16%, beach 18–20%, the rest forest, and never once the snow or the desert. There were four causes:

- "Setting off to explore" (ADR 14) only steered away from his last few stops, so he had no idea he hadn't seen the snow or the desert in days.
- When he did reach a new biome, it counted as "just seen" on his next decision, and he set off somewhere else. He touched the desert's edge and turned back.
- On a wet night, a cottage bed was the nearest thing for rest "however far" (ADR 14's never-stranded rule), so he walked back to town to sleep from anywhere on the planet.
- Exploring appealed only for its fun and to curious pets. A playful pet gets all the fun he wants from hide and seek and a swim, so he never set off.

## Decision

**He remembers where he's been, biome by biome.** The pet's state gains `travels`: the biome he was in at his last decision, when he arrived there, and when he was last in each biome. It's noted at each decision (`noteBiome`). Old saves load with an empty one.

**Exploring heads for the biome he's missed longest.** `exploringTowards` picks the biome he hasn't seen for longest (never beats any time). Of the few spots an explore leg could go to, `journeySpot` picks one in that biome, or else the one nearest it (`distanceToBiome`), or, once there, the one furthest from where he's been lately.

**He settles into the wild biomes for a while.** On reaching the beach, the desert or the snow, he explores inside it for `tuning.biomeStayHours` (3) before moving on. He passes through the forest (it's everywhere in between) and the town (small) without settling.

**Wanderlust, whatever his personality.** The score breakdown gains `wanderlust`, for setting off to explore only (`tuning.journeyActionIds`). It grows from nothing to `tuning.wanderlust` (0.08) over `tuning.wanderlustHours` (24) since he last saw the biome he's missed most. That's about what a much-loved pastime is worth, and well below an urgent need, so a hungry pet still eats first. A biome he's never seen counts as missed since the earliest place he remembers, so a newborn's wanderlust starts at nothing. It rests while he's settling into a wild biome, so he has time for a swim or a row there. Since wanderlust now draws him out, an explore leg gives less fun (4, was 12). Otherwise his fun sat near 100 and nothing that's mainly fun, like the boat, ever got a look-in.

**Never stranded, but no needless treks.** The "nearest thing however far" rule now covers only needs he can't meet on the spot. His bowl, tub and sleeping bag cover food, washing and rest, so today that means company (bird trees). Beyond 60 m he no longer weighs a berry bush, a cottage bed, a lakeside spot or a patch of long grass.

**Rain gets his umbrella.** Two free actions, only while it's raining where he is: "sitting under its umbrella" by day and "camping out under its umbrella" at night (a sleep, so it ends his day). Rain never puts him off them, as it does sitting or camping in the open, so he stays dry wherever he is. They're `openSkyOnly`: not offered right by a big tree or a door, where he's under cover already (and the umbrella would poke into the tree). When he's tired, a cottage bed within reach still wins, because indoors counts as shelter even for a bed only offered in the rain. When he isn't tired it doesn't: nobody goes to bed just to keep dry.

## Consequences

- **Where he goes** (two simulated weeks, seeds 1, 42 and 7, both lakes in the world, ADR 18):

  |                                 | Town  | Beach  | Desert | Snow   | Forest |
  | ------------------------------- | ----- | ------ | ------ | ------ | ------ |
  | Mildly playful (the live Wubbo) | 9–11% | 10–11% | 5–6%   | 10–13% | 61–66% |
  | No leanings                     | 9–11% | 11–13% | 8–15%  | 28–34% | 36–38% |

  Most days he sees four or five biomes.

- **Town at night:** nights in town dropped by three quarters. He only sleeps in a cottage when he's tired and one is within reach.
- **The snow is over-visited** by a pet with no leanings. Both poles are near everywhere, and he settles there for 3 hours each time. The desert is the furthest place from everything, so it gets less for its size. Both are tuning questions for later.
- **Saved pets** move into a new world version (the new actions changed the layout signature), back in town once, keeping their needs, memories and likes.
