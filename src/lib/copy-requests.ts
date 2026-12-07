import { z } from "zod";

/**
 * Copy requests: asking a named person to write the words of one pushed version. Kept one file per prototype, like review requests, and pinned to the
 * version they were made on. What a writer has done is not stored here but read from the version's suggestions (`lib/content.ts`): a request keeps
 * only what only it knows (who was asked, which lines, when they first opened it).
 */
export const copyRequestSchema = z.object({
  id: z.string().min(1),
  /** Dotted, as comments are filed: v0.2. */
  version: z.string().regex(/^v\d+\.\d+(?:\.\d+)?$/),
  message: z.string().max(2000),
  /** The languages asked for besides English, when the request is for translations. */
  languages: z.array(z.string().max(8)).max(8).optional(),
  /** The lines of the version's copy file the writers write. */
  keys: z.array(z.string().max(500)).max(5000),
  by: z.string().min(1),
  at: z.string(),
  /** When the person who asked finished with it. Reopening takes it off. */
  closedAt: z.string().optional(),
  writers: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        slackId: z.string().optional(),
        /** Theirs alone, in the link they are sent: it is how the page knows who is writing, with no sign-in. Never shown to anybody else. */
        key: z.string().optional(),
        openedAt: z.string().optional(),
      }),
    )
    .min(1)
    .max(20),
});
export const copyRequestsFileSchema = z.array(copyRequestSchema);
export type CopyRequest = z.infer<typeof copyRequestSchema>;

export type CopyStage = "sent" | "opened" | "submitted";

/** Where one writer has got to: what was asked of them, when they first opened it, and what they handed in (read from the suggestions, so never out of step with them). */
export type CopyWriter = { name: string; stage: CopyStage; openedAt?: string; submittedAt?: string; lines: number };

/** A request as the studio's pages show it: without anybody's key, and with each writer's stage. */
export type CopyRequestView = Pick<CopyRequest, "id" | "version" | "message" | "by" | "at" | "closedAt" | "languages"> & {
  lineCount: number;
  /** Lines the writers handed in with words that nobody has taken yet: what is left to look at. */
  waiting: number;
  writers: CopyWriter[];
};

export const STAGES: Record<CopyStage, string> = { sent: "Sent", opened: "Opened", submitted: "Submitted" };
