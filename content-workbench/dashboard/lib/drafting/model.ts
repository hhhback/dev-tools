import { z } from "zod";
import { MAX_PHOTOS } from "./photos";
import type { WritingKnowledge } from "./knowledge";
export const draftInput = z.object({
  keyword: z.string().trim().min(2).max(100),
  place: z.string().trim().max(150).default(""),
  notes: z.string().trim().max(3000).default(""),
  disclosure: z.enum(["none", "sponsored", "unknown"]).default("unknown"),
  referenceText: z.string().trim().max(12000).default(""),
});
export const generatedDraft = z
  .object({
    titles: z.array(z.string().min(1).max(150)).min(1).max(3),
    body: z.string().min(100).max(18000),
    photoNotes: z
      .array(
        z
          .object({
            photoId: z.string(),
            observation: z.string().max(800),
            caption: z.string().max(200),
          })
          .strict(),
      )
      .max(MAX_PHOTOS),
    referenceLessons: z
      .array(
        z
          .object({
            referenceId: z.string(),
            quote: z.string().max(100),
            lesson: z.string().max(600),
            application: z.string().max(600),
          })
          .strict(),
      )
      .max(8),
    checks: z.array(z.string().max(400)).max(12),
    hashtags: z.array(z.string().max(60)).max(12),
  })
  .strict();
export const reviewRequest = z
  .object({
    id: z.string().uuid(),
    title: z.string().trim().min(1).max(150),
    body: z.string().trim().min(100).max(18000),
  })
  .strict();
export const editorialReview = z
  .object({
    verdict: z.enum(["ready", "needs_confirmation", "needs_revision"]),
    summary: z.string().min(1).max(1500),
    issues: z
      .array(
        z
          .object({
            category: z.enum([
              "facts",
              "voice",
              "structure",
              "repetition",
              "disclosure",
            ]),
            quote: z.string().max(500),
            reason: z.string().max(600),
            suggestion: z.string().max(600),
          })
          .strict(),
      )
      .max(12),
    draft: generatedDraft,
  })
  .strict();
export type EditorialReview = z.infer<typeof editorialReview>;
export type DraftInput = z.infer<typeof draftInput>;
export type DraftResult = z.infer<typeof generatedDraft>;
export interface Reference {
  id: string;
  url: string;
  title: string;
  text: string;
  score: number;
  strengths: string[];
}
export interface Photo {
  id: string;
  filename: string;
  caption: string;
}
export interface DraftJob {
  engine?: {
    stage: string;
    startedAt: string;
    lastEventAt: string;
    event: string;
    error?: string;
  };
  ownerContext?: import("./voice").OwnerReview[];
  knowledge?: WritingKnowledge;
  kind?: "generate" | "review";
  parentId?: string;
  submitted?: { title: string; body: string };
  initialResult?: DraftResult;
  review?: EditorialReview;
  progress?: { stage: string; message: string; at: string }[];
  collection?: {
    candidates: number;
    attempted: number;
    read: number;
    selected: number;
  };
  promptVersion?: string;
  voiceSources?: { url: string; title: string }[];
  id: string;
  input: DraftInput;
  photos: Photo[];
  status:
    | "queued"
    | "searching"
    | "analyzing"
    | "planning"
    | "writing"
    | "refining"
    | "reviewing"
    | "done"
    | "failed";
  message: string;
  createdAt: string;
  updatedAt: string;
  pid: number | null;
  references: Reference[];
  warnings: string[];
  result: DraftResult | null;
  error: string | null;
}
