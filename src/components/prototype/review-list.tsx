"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useUser } from "@/lib/use-user";

import { RequestCard } from "./request-card";
import { RequestLinkButton } from "./request-link-button";
import { ReviewState } from "./review-state";
import { Chip } from "@/components/ui/chip";
import { Stamp } from "@/components/ui/stamp";
import { KIND_LABEL, type Comment } from "@/lib/comments";
import { keep, kept } from "@/lib/kept";
import { listComments, listReviews } from "@/lib/registry/actions";
import { dueLabel, pastDue, variantOf, type Review } from "@/lib/reviews";

/** What was read last, by prototype: shown at once when the list is opened again, then brought up to date. */
const last = new Map<string, Review[]>();

/**
 * A prototype's review requests, read from the store: newest first, and, when asked, the comments that were left for each (by
 * review id). Read when it becomes `active` and whenever the window is come back to, which is when somebody has probably finished.
 */
export function useReviews(slug: string, { active = true, comments = false }: { active?: boolean; comments?: boolean } = {}) {
  const [reviews, setReviews] = useState<Review[] | null>(() => last.get(slug) ?? null);
  const [problem, setProblem] = useState<string | null>(null);
  const [left, setLeft] = useState<Record<string, Comment[]>>({});

  const load = useCallback(async () => {
    const result = await listReviews(slug);
    if (!result.ok) return setProblem(result.error);
    setProblem(null);
    last.set(slug, result.value);
    keep(`studio.reviews:${slug}`, result.value);
    setReviews(result.value);
    if (!comments) return;
    // The comments live with their version, so each version asked about is read once.
    const found: Record<string, Comment[]> = {};
    await Promise.all(
      [...new Set(result.value.map((review) => review.version))].map(async (version) => {
        const read = await listComments(slug, version);
        if (!read.ok) return;
        for (const comment of read.value) if (comment.review && !comment.parentId) (found[comment.review] ??= []).push(comment);
      }),
    );
    setLeft(found);
  }, [slug, comments]);

  // What this browser saw last time is there at once (read after the first draw, so the page and the browser agree), and the read below brings it up to date.
  useEffect(() => {
    const before = kept<Review[]>(`studio.reviews:${slug}`);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read from the browser's own storage
    if (before) setReviews((now) => now ?? before);
  }, [slug]);

  useEffect(() => {
    if (!active) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first look, from the store
    void load();
    const again = () => document.visibilityState === "visible" && void load();
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [active, load]);

  return { reviews, left, problem, reload: load };
}

/** Each request in full: what was asked, of whom, and where each person has got to, with what they said and what they commented. */
export function ReviewCards({ slug, reviews, left }: { slug: string; reviews: Review[]; left: Record<string, Comment[]> }) {
  const { name: me } = useUser();
  return (
    <ul className="flex flex-col gap-4">
      {reviews.map((review) => {
        const done = review.reviewers.filter((one) => one.doneAt).length;
        const overdue = !!review.due && pastDue(review.due, review.dueBy) && done < review.reviewers.length;
        return (
          <RequestCard
            key={review.id}
            flag={overdue ? <Chip tone="exception">Overdue</Chip> : undefined}
            // What it was, quietly: the version (which opens its comments), how far it has got when several were asked, the day it was due, and when it was sent.
            meta={
              <>
                <Link href={`/prototypes/${slug}?v=${review.version}&comments=1`} className="hover:text-foreground hover:underline">
                  {review.version}
                </Link>
                {review.reviewers.length > 1 ? ` · ${done} of ${review.reviewers.length} in` : ""}
                {review.due ? ` · Due ${dueLabel(review.due, review.dueBy)}` : ""}
                {review.variants?.length ? ` · ${review.variants.map((one) => one.label).join(", ")}` : ""}
                {" · "}
                <Stamp iso={review.at} relative />
                {review.by !== me ? ` · ${review.by}` : ""}
              </>
            }
            message={review.message}
            people={review.reviewers.map((person) => {
              const comments = (left[review.id] ?? []).filter((comment) => comment.author.name.toLowerCase() === person.name.toLowerCase());
              const at = person.doneAt ?? person.openedAt;
              return {
                name: person.name,
                state: <ReviewState person={person} />,
                when: at ? <Stamp iso={at} relative /> : undefined,
                action: <RequestLinkButton kind="review" slug={slug} id={review.id} name={person.name} />,
                detail:
                  person.response || comments.length ? (
                    <>
                      {person.response ? <p className="whitespace-pre-wrap text-14 text-foreground">{person.response}</p> : null}
                      {comments.map((comment) => (
                        <Link key={comment.id} href={`/prototypes/${slug}?v=${review.version}&comment=${comment.id}`} className="line-clamp-2 text-12 text-foreground-muted hover:text-foreground">
                          #{comment.n} {comment.kind ? `${KIND_LABEL[comment.kind]} · ` : ""}
                          {review.variants?.length ? `${variantOf(review.variants, comment.variant)?.label ?? "Baseline"} · ` : ""}
                          {comment.text}
                        </Link>
                      ))}
                    </>
                  ) : undefined,
              };
            })}
          />
        );
      })}
    </ul>
  );
}
