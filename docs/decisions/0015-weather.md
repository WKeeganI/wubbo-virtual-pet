# 15. Weather

- **Status:** accepted
- **Date:** 2026-12-05

## Context

The sky only knew the time of day (ADR 6). We wanted a sun and moon you can see move, clouds, and real weather that suits each biome (ADR 11): snow in the snow, never rain in the desert. It also had to change what Wubbo does, not just how things look.

## Decision

**Worked out, never stored.** `weatherAt(world, point, nowMs)` in the brain gives the clouds, what's falling (none, rain or snow) and how hard, from the pet's clock and the place alone. The server, every visitor and the simulator all agree without passing weather around or saving it, and the brain stays pure (ADR 1).

**One storminess, read per biome.** Underneath is a smooth "storminess", 0 to 1: a fixed, hashed value every 4 hours, blended with a smoothstep. Each biome turns it into weather:

- **Town, forest, lake and beach:** clouds gather from 0.25, and above 0.62 it rains.
- **Snow:** above 0.5 it snows, so more often than it rains elsewhere.
- **Desert:** at most a few high clouds; it never rains.

The first day is always fair (a gentle start for a newborn), and the weather comes in over the next 12 hours.

**Fronts sweep across the planet.** Storminess is timed by distance along a fixed axis through the planet: a spot at one end gets the weather up to 12 hours before the other end. So it can be raining in town while the far side is clear. The first try timed it by longitude, so fronts went round the planet once a day, but at the poles every longitude is a few steps apart: it could be snowing on Wubbo and clear where you stood next to him. A straight axis has no such pinch point. A test checks the weather barely changes over 5 m anywhere, poles included.

**It changes what he does, through the scorer.** The AI still decides nothing (rule 2); this is ordinary scoring:

- **Out in the open is a little worse** while it's falling where he'd do it (`weatherDislike`, 0.07 at full strength).
- **Shelter is a little better** by the same amount while it's falling where he is. Shelter means cottages and bird trees (`sheltered: true` on the object).
- **Weather-only actions** are only offered while that weather is falling where he is, and the weather never puts them off: "splashing in puddles" (rain), "playing in the snow" (snow), and "sleeping in a cottage" (rain; on a fine night he camps out, ADR 12).
- **He says so.** The decision records what was falling, so the explanation reads "…; it's raining".

**In the browser:**

- **Sun and moon:** discs that follow the light, dimming behind cloud.
- **Sky and light:** the sky greys and the light dims with the clouds.
- **Clouds:** about 90 low-poly clouds drift over the whole planet in one draw call. Each shows and greys with the weather under it, so seen from space they gather where it's stormy and clear over the desert.
- **Rain and snow:** two instanced batches fall in a box of air round the camera. How many are drawn follows how hard it's falling, and the fog closes in.
- **HUD:** the clock shows a weather icon.

## Consequences

- **Two simulated weeks (seed 42, example personality):**
  - He camps out 12 nights and sleeps in a cottage on the 2 wet ones.
  - In the rain he goes to bird trees and looks round cottages.
  - A mildly playful pet splashes in puddles.
- **Cost:** three more draw calls (clouds, rain, snow). In heavy snow the stats overlay showed 25 draw calls and about 146k triangles, against about 110k with nothing falling, still at 60 fps.
- **Old saves** load: the new fields are optional or default (`weather` and `falling` on a decision, `biomes` on the world), and the world moves to version 12 with the cottage beds and sheltered bird trees.
- **Not yet:** weather doesn't wet or chill him (no hygiene or energy change from being out in it), and there's no thunder, wind or seasons. Those can come later through the same `weatherAt`.
