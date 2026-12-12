import type { BrainEvent, InteractionKind } from "@wubbo/brain";
import { z } from "zod";
import {
  digestFactsSchema,
  likeSchema,
  momentSchema,
  petStateSchema,
  worldSchema,
} from "./brain-schemas.ts";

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

/** `GET /api/v1/memories`: what the pet remembers and what it has come to like. */
export const memoriesResponseSchema = z.strictObject({
  favourite: likeSchema.nullable(),
  /** Most liked first. */
  likes: z.array(likeSchema),
  /** Newest first. */
  longTerm: z.array(momentSchema),
});
export type MemoriesResponse = z.infer<typeof memoriesResponseSchema>;

/** One Daily Digest: the facts, and the words written from them. */
export const digestEntrySchema = z.strictObject({
  /** "Wubbo's Daily Digest" */
  title: z.string(),
  /** The write-up: plain sentences written by code. */
  text: z.string(),
  facts: digestFactsSchema,
});
export type DigestEntry = z.infer<typeof digestEntrySchema>;

/** `GET /api/v1/digests`: the latest digests, newest first. */
export const digestsResponseSchema = z.strictObject({ digests: z.array(digestEntrySchema) });
export type DigestsResponse = z.infer<typeof digestsResponseSchema>;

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

/**
 * `POST /api/v1/say`: a sentence from the sentence builder, as a shape and word ids (never
 * text). The brain checks they're real and fit (`checkSaid`); this only keeps them small.
 */
export const sayRequestSchema = z.strictObject({
  shape: z.string().max(40),
  words: z.array(z.string().max(60)).max(2),
});
export type SayRequest = z.infer<typeof sayRequestSchema>;

/** What the pet said back. */
export const sayResponseSchema = z.strictObject({ reply: z.string() });
export type SayResponse = z.infer<typeof sayResponseSchema>;

/**
 * One thing a visitor said and the pet's reply, for the mailbag. The sentence is built from
 * the curated word list (never anyone's own words), so it's safe to show to everyone.
 */
export const letterSchema = z.strictObject({
  /** On the pet's clock. */
  atMs: z.number(),
  sentence: z.string(),
  reply: z.string(),
});
export type Letter = z.infer<typeof letterSchema>;

/** `GET /api/v1/mailbag`: what visitors said lately, and the pet's replies, newest first. */
export const mailbagResponseSchema = z.strictObject({ letters: z.array(letterSchema) });
export type MailbagResponse = z.infer<typeof mailbagResponseSchema>;

/** The letters among some events (what visitors said, and the replies), newest first. */
export function lettersFrom(events: readonly BrainEvent[]): Letter[] {
  return events
    .flatMap((e) =>
      e.type === "heard" ? [{ atMs: e.atMs, sentence: e.sentence, reply: e.reply }] : [],
    )
    .reverse();
}

/** The body of every error response. */
export const errorResponseSchema = z.strictObject({ error: z.string() });
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
