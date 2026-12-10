"use client";

import { useEffect, useRef, useState } from "react";

import { usePrototypeControls } from "@/components/prototype/use-prototype-controls";
import { useVersionVariants } from "@/components/prototype/use-version-variants";
import { SharedCommentsContext } from "@/components/prototype/shared-comments";
import type { Anchor } from "@/lib/comments";
import { controlParams, defaultValues, splitQuery, type ControlValues } from "@/lib/controls";
import { StudioProvider } from "@/lib/data/studio-store";
import { VARIANT_PARAM } from "@/lib/edits";
import { MotionProvider } from "@/lib/motion";
import { duration } from "@/lib/motion/tokens";
import { addSharedComment } from "@/lib/registry/actions";
import type { Person } from "@/lib/registry/types";
import { useUser } from "@/lib/use-user";

import { PrototypeControls } from "./about-panel";
import { FindYourself } from "./find-yourself";
import { HoldIntro, onceAfter } from "./hold-intro";
import { PageHeading } from "./page-heading";
import { PagedSheet, SheetRow, SheetRows } from "./paged-sheet";
import { HoldMenu, PhoneComposer } from "./phone-comment";

const NOTHING = { stamp: "", repoUrl: null, people: [], teams: [], projects: [], prototypes: [] };

type Props = {
  name: string;
  description: string;
  people: Person[];
  updatedAt: string;
  version: { label: string; url: string };
  slug: string;
  token: string;
  review: string;
};

/** What a press and hold in the prototype's page says (public/studio-review.js): where, what is there, and the variant it is on. */
type Held = { id: string; at: { x: number; y: number }; anchor: Anchor; variant?: string };

export function ShareLayer(props: Props) {
  return (
    <MotionProvider>
      <StudioProvider snapshot={NOTHING}>
        <SharedCommentsContext.Provider value={{ token: props.token }}>
          <Layer {...props} />
        </SharedCommentsContext.Provider>
      </StudioProvider>
    </MotionProvider>
  );
}

/**
 * The studio over a prototype opened as its own page on a phone (a share link moves there, so it is the real page: Safari's bars slide
 * away, and what is fixed or sticky in it is where it would be). Its comment script lays this page over it in a see-through frame, kept
 * hidden until a press and hold, and told where it was: this draws the menu (Comment or Controls), the comment box, the Controls sheet, and
 * once per phone how to use it, and asks to be hidden again when they have gone. A choice in Controls loads the page again with it.
 */
function Layer({ name, description, people, updatedAt, version, slug, token, review }: Props) {
  const parentOrigin = typeof window === "undefined" ? "" : window.location.origin;
  const tell = (message: object) => window.parent.postMessage(message, parentOrigin);

  // See-through, over the prototype: no background of its own. Safari paints a frame solid when the page in it has another colour scheme
  // than the frame, and the studio's theme sets this page's (dark on a phone in dark mode), so the frame is told this page's scheme
  // whenever it changes, and takes the same one.
  useEffect(() => {
    const root = document.documentElement;
    root.style.background = "transparent";
    document.body.style.background = "transparent";
    const scheme = () => tell({ type: "studio:layer:scheme", scheme: getComputedStyle(root).colorScheme });
    const watch = new MutationObserver(scheme);
    watch.observe(root, { attributes: true, attributeFilter: ["style", "data-theme", "class"] });
    scheme();
    tell({ type: "studio:layer:ready" });
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  const [held, setHeld] = useState<Held | null>(null);
  const [composing, setComposing] = useState<Held | null>(null);
  const [naming, setNaming] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);

  useEffect(() => {
    const heard = (event: MessageEvent) => {
      const data = event.data;
      if (event.source !== window.parent || event.origin !== window.location.origin || data?.type !== "studio:layer:hold" || typeof data.id !== "string") return;
      setHeld({ id: data.id, at: { x: Number(data.x), y: Number(data.y) }, anchor: data.anchor as Anchor, variant: typeof data.variant === "string" && data.variant ? data.variant : undefined });
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, []);

  // Once per phone, a moment after the prototype is there: how to use it.
  useEffect(
    () =>
      onceAfter("studio.review.intro", () => {
        tell({ type: "studio:layer:show" });
        setIntroOpen(true);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
    [],
  );

  // Hidden once nothing of it is left on screen, after the last one has gone the way it goes.
  const showing = !!held || !!composing || naming || controlsOpen || introOpen;
  const wasShowing = useRef(false);
  useEffect(() => {
    if (showing) {
      wasShowing.current = true;
      return undefined;
    }
    if (!wasShowing.current) return undefined;
    wasShowing.current = false;
    const timer = window.setTimeout(() => tell({ type: "studio:layer:hide" }), duration.deliberate * 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tell` is the same each time
  }, [showing]);

  // Comments: from whoever this browser chose to be, asked for first.
  const user = useUser();
  const author = user.name;
  const pin = (id: string, state: "show" | "saving" | "saved" | "remove", who?: string) => tell({ type: "studio:review:pin", id, state, name: who });
  const composingId = composing?.id;
  useEffect(() => {
    if (composingId && author) tell({ type: "studio:review:pin", id: composingId, state: "show", name: author });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tell` is the same each time
  }, [composingId, author]);

  // Controls: what the page's address says now, changed here, and the page loaded again with it when the sheet is let go of.
  const offered = usePrototypeControls(version.url);
  const variants = useVersionVariants(version.url);
  const [picked, setPicked] = useState<ControlValues | null>(null);
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const now = () => new URLSearchParams(window.parent.location.search);
  const valuesNow = () => ({ ...defaultValues(offered), ...splitQuery(now().toString(), offered).values });
  const values = picked ?? (controlsOpen ? valuesNow() : {});
  const variantNow = () => now().get(VARIANT_PARAM);
  const variant = chosen === undefined ? (controlsOpen ? variantNow() : null) : chosen;
  const closeControls = () => {
    setControlsOpen(false);
    const changed = picked !== null || chosen !== undefined;
    if (changed) {
      const url = new URL(window.parent.location.href);
      for (const control of offered?.controls ?? []) url.searchParams.delete(control.param ?? control.id);
      url.searchParams.delete(VARIANT_PARAM);
      for (const [key, value] of Object.entries(controlParams(offered, values))) url.searchParams.set(key, value);
      if (variant) url.searchParams.set(VARIANT_PARAM, variant);
      window.parent.location.replace(url.href);
    }
    setPicked(null);
    setChosen(undefined);
  };
  const controlsProps = {
    offered,
    variants,
    variant: variants.find((item) => item.id === variant)?.id ?? null,
    onVariant: (id: string | null) => setChosen(id),
    values,
    onValue: (id: string, value: string) => setPicked({ ...values, [id]: value }),
  };

  return (
    <>
      {held ? (
        <HoldMenu
          at={held.at}
          onClose={() => setHeld(null)}
          onControls={() => {
            setHeld(null);
            setControlsOpen(true);
          }}
          // The same tap that chose Comment opens the box, which is what lets the keyboard come up with it.
          onComment={() => {
            setComposing(held);
            setHeld(null);
            if (!author) setNaming(true);
          }}
        />
      ) : null}
      <FindYourself
        open={naming}
        slug={slug}
        version={version.url.split("/").pop() ?? ""}
        token={review}
        onClose={() => {
          setNaming(false);
          setComposing(null);
        }}
        onChosen={() => setNaming(false)}
      />
      <PhoneComposer
        open={!!composing && !!author && !naming}
        author={author ?? ""}
        onCancel={() => {
          if (composing) pin(composing.id, "remove");
          setComposing(null);
        }}
        onPost={async (text) => {
          if (!composing || !author) return null;
          pin(composing.id, "saving");
          const result = await addSharedComment(token, { text, anchor: composing.anchor, variant: composing.variant, by: author, avatar: user.profileOf(author).avatar });
          if (!result.ok) {
            pin(composing.id, "show", author);
            return result.error;
          }
          pin(composing.id, "saved");
          setComposing(null);
          return null;
        }}
      />
      <PagedSheet
        open={controlsOpen}
        onClose={closeControls}
        label={`About ${name}`}
        pages={{ options: { title: "Options", body: <PrototypeControls {...controlsProps} /> } }}
        home={(go) => (
          <>
            <div className="flex flex-col gap-4">
              <PageHeading name={name} versionLabel={version.label} people={people} updatedAt={updatedAt} />
              {description ? <p className="text-16 leading-[var(--leading-relaxed)] text-foreground-muted">{description}</p> : null}
            </div>
            {offered || variants.length ? (
              <SheetRows>
                <SheetRow label="Options" value={variants.find((one) => one.id === variant)?.label ?? (variants.length ? "Baseline" : undefined)} onClick={() => go("options")} />
              </SheetRows>
            ) : null}
          </>
        )}
      />
      <HoldIntro open={introOpen} onClose={() => setIntroOpen(false)} does="to comment or open controls" />
    </>
  );
}
