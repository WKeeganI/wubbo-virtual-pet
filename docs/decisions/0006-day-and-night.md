# 6. Day and night: the pet sleeps at night

- **Status:** accepted
- **Date:** 2026-12-03

## Context

Until now the pet had no sense of time of day. It went to bed whenever its energy got low, so it could sleep at 2 p.m., wake in the evening and potter about in the dark, and get two Daily Digests in one calendar day. For a pet people watch live, its day should look like a day.

The pet's clock is already real local time on the server (milliseconds since 00:00 on its first day), so time of day is free to use.

## Decision

The brain gets a sense of time (`packages/brain/src/clock.ts`). Night is 22:00–05:00, with two hours of dusk before and dawn after (`tuning.night`).

1. **How needs feel depends on the time of day** (`perceivedNeeds`). At night energy feels 30 lower and everything else 20 less pressing ("nothing seems worth staying up for"); by day energy feels 10 higher. Only urgency changes. The real values stay in the HUD and the "why".
2. **A bedtime rhythm** for a proper sleep (`rhythm` in the score breakdown). In daylight a flat push away (0.25), so only real exhaustion leads to a daytime sleep; otherwise the pet naps. After dark, a pull towards bed scaled by how tired the pet is (squared, like urgency), so a pet that wakes before dawn full of energy isn't drawn back. Naps get the opposite: pushed away at night.
3. **A night's sleep is 8 hours,** and while asleep the other needs drain at a quarter of their usual rate. A sleeping pet doesn't get bored or lonely.

Two fixes to the scorer came out of this:

- **Opportunity cost no longer counts the needs an action restores.** Sleeping was being charged for energy draining while asleep, so the more tired the pet, the more a sleep seemed to cost.
- **A tired pet loses interest in its pastimes** (enjoyment of anything that isn't rest fades with tiredness), so even a curious pet stops for a nap. A learned like is also muted when the pet has had its fill (a meal it loves is dull when full); personality isn't.

The web garden follows the same clock: sky and fog colour, a sun that rises in the east and sets in the west, cool moonlight, and stars that come out after dusk. `?local&hour=22` starts the local pet at a chosen time for trying it out.

## Consequences

- Every personality goes to bed between about 21:00 and 22:00 and wakes around 05:00, with naps in the afternoon. There's a test that the pet sleeps once a night, in the evening, for a whole simulated week.
- One Daily Digest per night again, so digests are numbered by day ("day 3"), where a late night still counts as the day before.
- The night is in the pet's clock's time zone, which on the server is the machine's (set `TZ` in Docker). Daylight saving shifts can make the clock an hour off from the wall for a day.
- More tuning numbers (`night`, `nightTiredness`, `nightCalm`, `dayAlertness`, `bedtimePull`, `asleepDecay`). `pnpm brain:sim` and the week-long tests are how to check changes to them.
