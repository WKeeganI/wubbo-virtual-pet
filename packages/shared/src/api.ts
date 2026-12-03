import type { InteractionKind } from "@wubbo/brain";
import { z } from "zod";
import { petStateSchema, worldSchema } from "./brain-schemas.ts";

/** Every route lives under this prefix, so a breaking change can move to /api/v2. */
export const API_PREFIX = "/api/v1";

/** One line in the "what's been happening" log, written by code from the brain's events. */
export const logLineSchema = z.strictObject({
  /** Simulated time, in milliseconds since day 1, 00:00. */
  atMs: z.number(),
  text: z.string(),
});
// `z.infer` turns a schema into the TypeScript type it parses to, so the type is never
// written twice.
export type LogLine = z.infer<typeof logLineSchema>;

/** Everything a page needs to draw the pet: `GET /api/v1/now`, and the first stream message. */
export const snapshotSchema = z.strictObject({
  pet: petStateSchema,
  world: worldSchema,
  /** The pet's clock: milliseconds since day 1 (the day it was born), 00:00. */
  nowMs: z.number(),
  /** Newest first. */
  log: z.array(logLineSchema),
});
export type PetSnapshot = z.infer<typeof snapshotSchema>;

/** `GET /api/v1/feed`: recent log lines, newest first. */
export const feedResponseSchema = z.strictObject({ lines: z.array(logLineSchema) });
export type FeedResponse = z.infer<typeof feedResponseSchema>;

/*
 * The live stream (`GET /api/v1/stream`, Server-Sent Events). Each message has an event
 * name and a JSON body. A page gets a full snapshot when it connects (and again after any
 * reconnect), then small updates.
 */
export const streamMessageSchemas = {
  /** The whole picture. Sent first. */
  snapshot: snapshotSchema,
  /** Sent every tick (about once a second): the pet and its clock. */
  tick: z.strictObject({ nowMs: z.number(), pet: petStateSchema }),
  /** Sent when the world changes, e.g. the ball was thrown. */
  world: z.strictObject({ world: worldSchema }),
  /** New log lines, newest first. */
  log: z.strictObject({ lines: z.array(logLineSchema) }),
} as const;

export type StreamEventName = keyof typeof streamMessageSchemas;
export const STREAM_EVENT_NAMES = Object.keys(streamMessageSchemas) as StreamEventName[];

/**
 * A mapped type: one `{ event, data }` shape per stream event, as a union. Roughly a
 * family of C# records generated from a dictionary of schemas.
 */
export type StreamMessage = {
  [Name in StreamEventName]: { event: Name; data: z.infer<(typeof streamMessageSchemas)[Name]> };
}[StreamEventName];

/** What a visitor can do, for `POST /api/v1/interactions`. */
export const INTERACTION_KINDS = [
  "feed",
  "pet",
  "throwBall",
] as const satisfies readonly InteractionKind[];

export const interactionRequestSchema = z.strictObject({ kind: z.enum(INTERACTION_KINDS) });
export type InteractionRequest = z.infer<typeof interactionRequestSchema>;

/** The body of every error response. */
export const errorResponseSchema = z.strictObject({ error: z.string() });
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
