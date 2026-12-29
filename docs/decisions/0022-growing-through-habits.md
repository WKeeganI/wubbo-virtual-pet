# 22. Growing through habits

- **Status:** accepted
- **Date:** 2026-12-28

## Context

Wubbo has one continuous life. Visitors should be able to recognise him, see how his habits have changed him and understand where a new feature came from.

## Decision

At the end of each day the brain runs `evolve` alongside memory consolidation. The same experiences give the same result without consuming any random numbers. The Daily Digest records the reasons that night so later rule changes leave past stories intact.

The strongest habit with a score of at least one earns a small change, up to ten steps on each path. Time in a biome counts completed activities at their targets. Walking, train rides and overnight sleep stay out of those totals. Walking distance and train rides contribute to Comet separately. Little features grow in over four nights. Up to two are visible at once. When a new one is earned, the oldest makes room once fully grown. Keeping a list of past features prevents an old milestone from triggering again every night. This leaves room for future updates even after years of play.

From the fourteenth night, a path can transform Wubbo if it has shaped him at least six times, shares or holds the lead and wins again that day. The first major form stays with him. Other habits can still change his coat, size and features. Looks have no effect on scoring or movement.

The save holds the form, growth, features and counters alongside the rest of the pet. Older saves open as the original blob. Past boat trips still count because the pet already remembers them. We start measuring time in the desert with this update.

## When forms collide

After the first transformation, keep the last ten daily winners in the save. Days without a qualifying habit leave that list alone. A different path that wins at least six times gives Wubbo a hybrid form. Six is a strict majority, so two partners cannot qualify together. When the partner falls below six wins, the original silhouette returns. The digest records both changes. A rolling history lets long-lived pets change even after their lifetime growth counters reach ten.

The pair determines the silhouette, with the original path contributing most of the coat colour. Small earned features stay separate. The hybrid is derived from the saved history so it needs no second form field. Pets saved before this update start with an empty history and keep their existing form.

## Adding activities

For each new activity, decide what trace it leaves on Wubbo. Add its action ID and weight to the appropriate path in `packages/brain/src/evolution.ts`, or give it a new path. A weight of 0.5 means doing it twice in one day earns one point towards that habit. Test the action and the explanation in the digest.

For a new form, add its stable ID, growth rules and text, then its coat and meshes in `apps/web/src/scene/looks.ts`. Give it a sample routine and check all stages in `?local&looks`. The preview uses the same brain rules and models as the garden, with no connection to the public pet.

## Appearance wishes

A visitor can choose a feature on the Looks tab or in the sentence builder. Both send the same `look-great` sentence on confirmation. The board shows every open appearance wish, including those outside the overall top ten. A vote helps prioritise updates and leaves the growth rules alone.

Add ideas with `feature` in `packages/brain/src/words-data.ts`. Its text determines the saved word ID, so keep it stable. Once the model and earning rule are ready, supply the corresponding path as the last argument. The existing startup check grants that wish once and keeps its votes. The board and mailbag distinguish what an update made possible from what the pet is growing, has grown or once had.
