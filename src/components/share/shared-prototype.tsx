"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { SelectionPanel } from "@/components/handoff/part-panel";
import { useUrlParam } from "@/lib/use-url-param";
import { useSharedHandoff } from "@/components/handoff/use-shared-handoff";
import type { Selection } from "@/lib/handoff-selection";

import { SharedCommentsContext } from "@/components/prototype/shared-comments";
import { ColumnHandle, RevealTab } from "@/components/prototype/column-handle";
import { ViewControls, ViewMenu } from "@/components/prototype/view-menu";
import {
  LanguageMenu,
  LanguageToggle,
} from "@/components/prototype/language-menu";
import { DocumentIcon, FlowIcon, GithubIcon, SideBySideIcon, TapIcon, WriteIcon } from "@/components/shell/nav-icons";
import { PrototypeFrame, SIDE_GAP } from "@/components/ui/prototype-frame";
import { StudioProvider, useStudioActions } from "@/lib/data/studio-store";
import { hintFullscreen } from "@/lib/fullscreen-hint";
import { useDevice, useFit, useInApp, useZoom } from "@/lib/use-device";
import { useUser } from "@/lib/use-user";

import { AboutSheet } from "./about-sheet";
import { HoldIntro } from "./hold-intro";
import { PagedSheet, SheetRow, SheetRows } from "./paged-sheet";
import { FindYourself } from "./find-yourself";
import { ContentPanel, type ContentView } from "./content-panel";
import { useDocComments } from "./doc-comments";
import { sectionLink } from "@/lib/section-link";
import { ThanksDialog } from "./thanks";
import { AboutBody, AboutPanel, PrototypeControls } from "./about-panel";
import { PageHeading } from "./page-heading";
import { useDocStage } from "./doc-stage";
import { can, roleOf } from "./role";
import type { CopySection } from "@/lib/registry/content";

import { useSharedCopy } from "./shared-copy";
import { useDocColumns } from "./use-doc-columns";
import { findScreen } from "@/lib/find-screen";
import { OpenMenu } from "./open-menu";
import { HoldMenu, PhoneComposer } from "./phone-comment";
import { ReviewTip } from "./review-welcome";
import { WelcomeModal, type WelcomeMode } from "./welcome-modal";
import { REVIEW_COMMENTED } from "@/lib/review-events";
import { ReviewPanel } from "./review-panel";
import { ShellRailContext } from "@/components/shell/shell-rail";
import { BarMenu } from "./bar-menu";
import { SharedDocsMenu, type DocLinks } from "./shared-docs-menu";

import { MotionProvider } from "@/lib/motion";
import {
} from "@/components/prototype/controls-panel";
import { useVersionVariants } from "@/components/prototype/use-version-variants";
import { usePrototypeFlow } from "@/components/prototype/use-prototype-flow";
import { usePrototypeControls } from "@/components/prototype/use-prototype-controls";
import { Button, controlOn, IconButton } from "@/components/ui/button";
import type { ContentUi } from "@/components/prototype/content-layer";
import { isLanguage, type LanguageId } from "@/lib/languages";
import { setLanguage, useLanguage } from "@/lib/use-language";
import { sharedContent, useContent } from "@/components/prototype/use-content";
import {
  drafted,
  keyOf,
  newContentId,
  ownOption,
  ownText,
  type Where,
} from "@/lib/content";
import { useLiveControls } from "@/components/prototype/use-live-controls";
import {
  applyControls,
  controlParams,
  defaultValues,
  splitQuery,
  variantControl,
  type ControlValues,
} from "@/lib/controls";
import { VARIANT_PARAM } from "@/lib/edits";
import { useLiveParam } from "@/components/prototype/use-live-param";
import { withParams, type Flow } from "@/lib/flow";
import type { Person } from "@/lib/registry/types";
import type { Anchor } from "@/lib/comments";
import { publicOrigin } from "@/lib/public-origin";
import { addSharedComment } from "@/lib/registry/actions";
import { variantOf, type ReviewRequest } from "@/lib/reviews";
import { useMediaQuery } from "@/lib/use-media-query";

/**
 * A shared version, laid out like the prototype's own page without the studio
 * around it: the same side column (name, who and when, what it is, its
 * variants) beside the prototype on a phone. Nothing here can be changed.
 * Opened on a phone, it is the prototype itself filling the screen, with the
 * rest behind an About button.
 */
/** Nothing of the registry goes to somebody with only a share link: the studio's context is there, and empty. */
/** A press and hold on a phone: the script's id for it, where the finger is on the screen, and what is under it. */
type Held = {
  id: string;
  at: { x: number; y: number };
  anchor: Anchor;
  variant?: string;
};

const NOTHING = {
  // Empty: a share page never checks the registry for changes.
  stamp: "",
  repoUrl: null,
  people: [],
  teams: [],
  projects: [],
  prototypes: [],
};

export function SharedPrototype(props: Parameters<typeof Shared>[0]) {
  return (
    <MotionProvider>
      <StudioProvider snapshot={NOTHING}>
        <SharedCommentsContext.Provider
          value={{ token: props.token, as: props.reviewer?.name }}
        >
          <Shared {...props} />
        </SharedCommentsContext.Provider>
      </StudioProvider>
    </MotionProvider>
  );
}

function Shared({
  name,
  description,
  people,
  updatedAt,
  version,
  review,
  slug,
  versionKey,
  docs,
  token,
  dev = false,
  request,
  reviewer,
  stakeholder = false,
  asked: ask,
  languages = [],
  start,
}: {
  name: string;
  description: string;
  people: Person[];
  updatedAt: string;
  version: { label: string; url: string; readyForDev?: boolean };
  /** Added to the prototype's address, which is what lets a press and hold leave a comment. */
  review: string;
  /** The share link's token, which is what lets comments be read and written here. */
  token: string;
  slug: string;
  /** The version as it is stored (v2.0), which comments are filed under. */
  versionKey: string;
  /** Where its design, write-up, copy documents and files on GitHub are, for those that exist. */
  docs: DocLinks;
  /** A dev link: its canvas opens in Dev, with the Design/Dev toggle. */
  dev?: boolean;
  /** Opened for a review request: the side column is the review (what was asked, the variations to look at, sending it) and the rest of the page's extras are left out. */
  request?: ReviewRequest;
  /** On a review link: who it is for, and the key that is theirs alone. They are that person here whoever this browser has chosen to be. */
  reviewer?: { name: string; key: string };
  /** Opened from the copy document's link: the document is open beside the prototype, to read and comment on, and nothing in it is written. */
  stakeholder?: boolean;
  /** A copywriter's link: what was said when the lines were asked for, if anything. */
  asked?: { message: string };
  /** The languages a request for translations asks for, besides English: what the writer chooses between. None for an ordinary request. */
  languages?: string[];
  /** On a review link opened from the QR code: the screen to open on (the prototype's own query), instead of the first variation asked about. */
  start?: string;
}) {
  const offered = usePrototypeControls(version.url);
  const variants = useVersionVariants(version.url);
  const [picked, setPicked] = useState<ControlValues>({});
  // A review opens on the first variation it asked about: its studio variant, and anything else its setup says, as the prototype's own place.
  const firstAsked = new URLSearchParams(
    start ?? request?.variants?.[0]?.setup ?? "",
  );
  const [chosen, setChosen] = useState<string | null>(() =>
    firstAsked.get(VARIANT_PARAM),
  );
  const values = { ...defaultValues(offered), ...picked };
  const variant = variants.find((item) => item.id === chosen)?.id ?? null;
  // Where the prototype has put itself in its own address beyond its controls (see the studio's prototype page).
  const [extra, setExtra] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      [...firstAsked].filter(([key]) => key !== VARIANT_PARAM),
    ),
  );
  // A review's chips take the prototype to a setup: the baseline is none of it.
  const showSetup = (setup: string) => {
    const rest = Object.fromEntries(new URLSearchParams(setup));
    setChosen(rest[VARIANT_PARAM] ?? null);
    delete rest[VARIANT_PARAM];
    setPicked({});
    setExtra(rest);
  };
  // The variant in the frame's address: the chosen one, or, once the page can change variant as it is, the one it was loaded with (it is told the rest).
  const addressVariant = useLiveParam(version.url, variant, "variant", "studio:variant");
  const withVariant = (url: string) =>
    addressVariant ? withParams(url, { [VARIANT_PARAM]: addressVariant }) : url;
  const controlled = withParams(
    applyControls(version.url, offered, values),
    extra,
  );
  const chosenAddress = withVariant(controlled);
  const address = `${chosenAddress}${chosenAddress.includes("?") ? "&" : "?"}review=${encodeURIComponent(review)}`;

  // A handed-off version: its screens are marked Ready for dev on the canvas, and a tap on a part says what it is.
  const handoffAll = useSharedHandoff(
    slug,
    version.url.split("/").pop() ?? "",
    token,
  );
  const handoff = request ? null : handoffAll;
  const [section, setSection] = useState<Selection | null>(null);

  const phone = useMediaQuery("(max-width: 639px)");
  // What the iframe is given: `studio=1` added, held still once the prototype can take control changes as messages.
  const [flowOpen, setFlowOpen] = useState(false);
  const [rail, setRail] = useState<HTMLElement | null>(null);
  // Lines of one section of the copy (a link from a copy doc): the canvas opens zoomed to them.
  const findParam = useUrlParam("find");
  // The lines of a section whose canvas was asked for in the document win over the link's own.
  const [sectionFind, setSectionFind] = useState<string[] | undefined>(
    undefined,
  );
  const focusFind = useMemo(
    () =>
      sectionFind ??
      (findParam ? findParam.split("|").filter(Boolean) : undefined),
    [findParam, sectionFind],
  );
  // A screen or flow of the canvas to open on (`?focus=<id>`, with `#canvas`).
  const focusId = useUrlParam("focus") ?? undefined;
  // A canvas link (`#canvas`) opens straight onto it, except on a phone, which has no way to leave it.
  useEffect(() => {
    if (
      window.location.hash !== "#canvas" ||
      !window.matchMedia("(min-width: 640px)").matches
    )
      return;
    const timer = window.setTimeout(() => setFlowOpen(true));
    return () => window.clearTimeout(timer);
  }, []);
  const live = useLiveControls(
    phone ? address : chosenAddress,
    `${version.url}|${addressVariant ?? ""}|${phone}`,
    { ...controlParams(offered, values), ...extra },
    flowOpen,
  );
  const frameUrl = live.src;
  // The prototype moved itself: the controls and the setup comments are left on follow it.
  const followPlace = (search: string) => {
    const { values: next, extra: rest } = splitQuery(search, offered);
    const all = { ...defaultValues(offered), ...next };
    const moved = withVariant(
      withParams(applyControls(version.url, offered, all), rest),
    );
    live.follow(
      phone
        ? `${moved}${moved.includes("?") ? "&" : "?"}review=${encodeURIComponent(review)}`
        : moved,
      { ...controlParams(offered, all), ...rest },
    );
    setPicked(next);
    setExtra(rest);
  };
  // The canvas, as on the prototype's own page: the flow if it has one, the variants if it has some. Opening it takes the column's room.
  const flow = usePrototypeFlow(version.url);
  const variantsCanvas = (() => {
    const control = variantControl(offered);
    if (!control) return null;
    const setups: Record<string, string> = {};
    const screens = control.options.map((option) => {
      setups[option.value] =
        applyControls(version.url, offered, {
          ...defaultValues(offered),
          ...picked,
          [control.id]: option.value,
        }).split("?")[1] ?? "";
      return {
        id: option.value,
        name: option.label,
        params:
          option.value === control.default
            ? {}
            : { [control.param ?? control.id]: option.value },
      };
    });
    return { flow: { screens, edges: [] } satisfies Flow, setups };
  })();
  const wide = useMediaQuery("(min-width: 64rem)");
  const [aboutOpen, setAboutOpen] = useState(false);
  // Said once per device, a moment after the prototype is there (its script says the same for a prototype opened on its own).
  const [introOpen, setIntroOpen] = useState(false);
  useEffect(() => {
    // On a review it follows the welcome instead (see `continueFromWelcome`).
    if (!phone || request) return undefined;
    try {
      if (localStorage.getItem("studio.review.intro")) return undefined;
    } catch {
      return undefined;
    }
    // Marked as seen when it shows, not before: a development build runs this twice, and the first must not use it up.
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem("studio.review.intro", "1");
      } catch {
        // Shown again next time without storage.
      }
      setIntroOpen(true);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [phone, request]);
  // Every way in opens with a welcome, once on this device (a review once per request): which one, and so what it says, is how they came. Then,
  // on a review, a tip beside the prototype on a computer (how to leave feedback with the keyboard), and on a phone the instruction for press
  // and hold. A phone is welcomed on a review only: the other links move it on to the prototype's own page, or are for a computer.
  const requestId = request?.id;
  const welcomeMode: WelcomeMode = request ? "review" : dev ? "dev" : reviewer ? "copy" : "share";
  const welcomeKey = request ? `studio.review.welcome.${request.id}` : `studio.welcome.${welcomeMode}`;
  // Whether this is somebody's first time, as the page loads: the welcome is theirs to take in, so the canvas card (a second
  // thing to read, and one that isn't for a first look) is held back for the whole of that visit, and comes on a later one.
  const [firstVisit] = useState(() => {
    try {
      return typeof window === "undefined" || !localStorage.getItem(welcomeKey);
    } catch {
      return true;
    }
  });
  const tile = useRef<HTMLDivElement>(null);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [tipOpen, setTipOpen] = useState(false);
  useEffect(() => {
    if (phone && !requestId) return undefined;
    try {
      if (localStorage.getItem(welcomeKey)) return undefined;
    } catch {
      return undefined;
    }
    // Marked as seen when it is let go of, not when it shows: a development build runs this twice.
    const timer = window.setTimeout(() => setWelcomeOpen(true), 500);
    return () => window.clearTimeout(timer);
  }, [welcomeKey, phone, requestId]);
  const continueFromWelcome = () => {
    setWelcomeOpen(false);
    try {
      localStorage.setItem(welcomeKey, "1");
    } catch {
      // Shown again next time without storage.
    }
    if (!requestId) return;
    // A beat after the dialog has gone, so the next thing arrives on its own.
    window.setTimeout(() => {
      if (!phone) return setTipOpen(true);
      try {
        if (localStorage.getItem("studio.review.intro")) return;
        localStorage.setItem("studio.review.intro", "1");
      } catch {
        return;
      }
      setIntroOpen(true);
    }, 400);
  };
  const welcome = <WelcomeModal open={welcomeOpen} mode={welcomeMode} request={request} steps={!phone} onContinue={continueFromWelcome} />;
  // A press and hold goes on past the moment the menu appears over the finger, onto this page: which must not start selecting text any more
  // than the prototype's own does (public/studio-review.js). Fields excepted, so typing still works.
  useEffect(() => {
    if (!phone) return undefined;
    const style = document.createElement("style");
    style.textContent =
      "html,html *:not(input):not(textarea):not([contenteditable]){-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}";
    document.head.appendChild(style);
    const keep = (event: Event) => {
      const target = event.target as Node | null;
      const element =
        target?.nodeType === Node.TEXT_NODE
          ? target.parentElement
          : (target as Element | null);
      if (!element?.closest?.("input,textarea,[contenteditable]"))
        event.preventDefault();
    };
    document.addEventListener("selectstart", keep, true);
    return () => {
      style.remove();
      document.removeEventListener("selectstart", keep, true);
    };
  }, [phone]);
  // A press and hold in the prototype (public/studio-review.js) says where, and what is there. The menu and the comment box are drawn here, in
  // the screen: the prototype's own page is as tall as the prototype, so it can't say where the screen is. The script draws the pin.
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [composing, setComposing] = useState<Held | null>(null);
  useEffect(() => {
    if (!phone) return undefined;
    const asked = (event: MessageEvent) => {
      const data = event.data;
      if (
        event.origin !== window.location.origin ||
        event.source !== frameRef.current?.contentWindow ||
        data?.type !== "studio:review:hold" ||
        typeof data.id !== "string"
      )
        return;
      // The finger's place is in the frame's own pixels; the frame is as wide as the screen and as tall as the page.
      const box = frameRef.current.getBoundingClientRect();
      setHeld({
        id: data.id,
        at: { x: box.left + Number(data.x), y: box.top + Number(data.y) },
        anchor: data.anchor as Anchor,
        variant:
          typeof data.variant === "string" && data.variant
            ? data.variant
            : undefined,
      });
    };
    window.addEventListener("message", asked);
    return () => window.removeEventListener("message", asked);
  }, [phone]);
  /** Tells the script what to do with the pin it keeps for a hold: show it (for whom), pulse it while saving, keep it, or take it away. */
  const pin = (
    id: string,
    state: "show" | "saving" | "saved" | "remove",
    who?: string,
  ) =>
    frameRef.current?.contentWindow?.postMessage(
      { type: "studio:review:pin", id, state, name: who },
      window.location.origin,
    );

  // Comments are the studio's own; nothing else of its toolbar comes with them.
  const user = useUser();
  // On a personal review link they are who the link is for; otherwise who this browser chose (asked for by search, as a share link does).
  // Content mode: suggesting new wording for the page's text. It needs somebody to say it is from, so it opens once there is one.
  const [wantContent, setWantContent] = useState(stakeholder);
  const [picking, setPicking] = useState(true);
  const [show, setShow] = useState(true);
  const [where, setWhere] = useState<Where | null>(null);
  // The version's words are a document beside the prototype, and the line its cursor is in is the one the prototype shows.
  const [view, setView] = useState<ContentView>(stakeholder ? "doc" : "lines");
  const [docFocus, setDocFocus] = useState<number | null>(null);
  // A link that says so (a Slack message about a comment) opens on the document: read in the browser, as the page stays prerendered.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is read after the page is there
    if (new URLSearchParams(window.location.search).has("doc")) setView("doc");
  }, []);
  // The line chosen in the list of changes: the prototype is scrolled to it, as it is for the line the document's cursor is in.
  const [revealed, setRevealed] = useState<number | null>(null);
  const [shownSection, setShownSection] = useState<{ lines: number[]; nonce: number } | null>(null);
  // The words being typed in a cell of the document, drawn in the prototype as they are typed.
  const [docLive, setDocLive] = useState<{ where: Where; text: string } | null>(
    null,
  );
  const author = reviewer?.name ?? user.name;
  // Whoever has said who they are sees their own version of the prototype, in Content mode or out of it.
  const mine = !!author && !request;
  // A request for translations opens on the first language asked for; the words suggested go to the language shown.
  const language = useLanguage();
  // The version's words are read for anybody with a link (not a review): whether it has any decides whether the details column is a document.
  const copy = useSharedCopy(token, !request, languages.length ? language : "en", !!reviewer);
  // Who is looking decides what is offered (see `role.ts`); nothing below asks which link it was.
  const role = roleOf({ request: !!request, stakeholder, writing: wantContent || !!reviewer });
  const allowed = can(role);
  // A viewer's page is the document whenever the version has words (and from the start on the copy document's own link); the document is read, and nothing in it is written.
  const viewerDoc = role === "viewer" && !request && (stakeholder || copy.status === "ready");
  const contentOn = (wantContent || viewerDoc) && (!!author || role === "viewer") && !request;
  const asked = languages.join(",");
  useEffect(() => {
    if (asked && isLanguage(asked.split(",")[0]))
      setLanguage(asked.split(",")[0] as LanguageId);
  }, [asked]);
  const contentApi = useMemo(
    () => sharedContent(token, language),
    [token, language],
  );
  const content = useContent(contentApi, author ?? "", mine || viewerDoc);
  // Command Z takes back the last words suggested, Command Y (or Shift Command Z) puts them again. A field being typed in has its own, so it is left to.
  const { undo, redo } = content;
  useEffect(() => {
    if (!contentOn) return undefined;
    const pressed = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      const again = key === "y" || (key === "z" && event.shiftKey);
      if (key !== "z" && !again) return;
      if (
        (event.target as HTMLElement | null)?.closest?.(
          "input,textarea,[contenteditable]:not([contenteditable='false'])",
        )
      )
        return;
      event.preventDefault();
      (again ? redo : undo)();
    };
    window.addEventListener("keydown", pressed);
    return () => window.removeEventListener("keydown", pressed);
  }, [contentOn, undo, redo]);
  // A link that ends in ?content=1 opens it.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("content") === "1")
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the address can only be read once the page is there
      setWantContent(true);
  }, []);
  const typeOver = (at: Where, text: string) => {
    const line = content.lines.find((one) => keyOf(one) === keyOf(at));
    const typed = text.trim();
    // Nothing is suggested by clearing the words, or by typing what they already say.
    if (!typed || (!line && typed === at.was.trim())) return;
    content.change({
      kind: "suggest",
      ...at,
      id: newContentId(),
      option: line ? ownOption(line, author ?? "")?.id : undefined,
      text,
    });
  };
  // What is drafted and not yet handed in is what Submit sends; once everything written is in, it says so.
  const waiting = drafted(content.lines, author ?? "").length;
  const submittedAll =
    !waiting &&
    content.lines.some(
      (one) =>
        ownText(one, author ?? "") !== null ||
        one.notes.some((note) => note.by === author),
    );
  // Handing in waits for the store to have it before it says so, and then says so with the same card as a review.
  const [submitting, setSubmitting] = useState(false);
  const [thanked, setThanked] = useState(false);
  const submitCopy = async () => {
    setSubmitting(true);
    const problem = await content.submit();
    setSubmitting(false);
    if (!problem) setThanked(true);
  };
  // The document is drawn in the column (`docShown`); the column is the wide one, and the prototype is set up beside it, only while the document is open (`docOpen`); a viewer opens it with See copy doc.
  const docShown = contentOn && view === "doc" && copy.status !== "none";
  const docOpen = docShown;
  // A language column for each language the document has, unless the document is being translated (then it is written in one language at a time).
  const docColumns = useDocColumns(token, docShown && !languages.length);
  // The prototype beside the document shows what a section's heading asks for: its first line in the prototype, or its lines on the canvas.
  const showSection = (
    action: "prototype" | "canvas",
    section: CopySection,
  ) => {
    showPrototype();
    if (action === "canvas") {
      setSectionFind(section.find);
      setFlowOpen(true);
    } else {
      setFlowOpen(false);
      void goToLines(section.entries.map((entry) => entry.index), true);
    }
  };
  /** How many searches for a line's screen are waiting on pages being read: while any is, the page says so. */
  const [finding, setFinding] = useState(0);
  /** A line somebody asked for that no screen of the prototype shows: said for a moment. */
  const [nowhere, setNowhere] = useState(false);
  /** The latest ask to go somewhere: an answer that comes after another has been asked for is left unused. */
  const seeking = useRef(0);
  const cursorTimer = useRef(0);
  /**
   * The prototype is taken to a screen that shows one of these lines (the quiz open at its step, the results) unless the one it is on does, and the page follows to the line.
   * `told`: somebody asked for it (a section's button), so a wait is said; a cursor moving through the document is not interrupted by it.
   */
  const goToLines = async (lines: number[], told: boolean) => {
    const asked = ++seeking.current;
    let focus = lines[0] ?? null;
    let moved = false;
    if (flow?.screens.length) {
      // The screen the prototype is on: the one whose parameters it has all of, the most specific first.
      const params = { ...controlParams(offered, values), ...extra };
      let here: (typeof flow.screens)[number] | null = null;
      for (const screen of flow.screens) {
        const wanted = Object.entries(screen.params);
        if (wanted.every(([key, value]) => params[key] === value) && wanted.length > (here ? Object.keys(here.params).length : -1)) here = screen;
      }
      const all = new Map(copy.sections.flatMap((one) => one.entries.map((entry) => [entry.index, entry.value] as const)));
      const found = await findScreen(version.url, flow.screens, all, lines, (on) => setFinding((now) => now + (on ? 1 : -1)), here);
      if (asked !== seeking.current) return;
      if (!found) {
        setNowhere(true);
        window.setTimeout(() => setNowhere(false), 2500);
      }
      if (found) {
        focus = found.line;
        if (found.screen.id !== here?.id) {
          const { values: next, extra: rest } = splitQuery(new URLSearchParams(found.screen.params).toString(), offered);
          setPicked(next);
          setExtra(rest);
          moved = true;
        }
      }
    }
    if (!moved && !told) return setDocFocus(focus);
    // Let go first, so a line shown again scrolls to it again, and the new screen's page finds it as it loads.
    setDocFocus(null);
    window.setTimeout(() => setDocFocus(focus), 0);
  };
  // The screens are read once the document is open, out of sight, so most taps have their screen known already (and are kept for the next visit).
  useEffect(() => {
    if (!docOpen || !flow?.screens.length || copy.status !== "ready") return;
    const all = new Map(copy.sections.flatMap((one) => one.entries.map((entry) => [entry.index, entry.value] as const)));
    void findScreen(version.url, flow.screens, all, []);
  }, [docOpen, flow, copy.status, copy.sections, version.url]);
  /** Words typed into a line of the document: a suggestion for it, the same as words typed over it in the design (a line nobody has touched has no place on the page yet, which the page finds by its tag). */
  const writeLine = (line: number, was: string, text: string) => {
    const existing = content.lines.find((one) => one.line === line);
    const own = existing ? ownOption(existing, author ?? "") : null;
    // As in the design: nothing is suggested by clearing the words, or by typing what they already say.
    if (!own && (!text.trim() || text.trim() === was.trim())) return;
    content.change({
      kind: "suggest",
      line,
      selector: existing?.selector ?? "",
      node: existing?.node,
      was: existing?.was ?? was,
      id: newContentId(),
      option: own?.id,
      text,
    });
  };
  // Someone reading the document without a name (a viewer) writes nothing, but the line they tap is still shown in the prototype, as it is for a writer.
  const contentUi: ContentUi | null = mine || (viewerDoc && docOpen)
    ? {
        picking: contentOn && picking && allowed.write,
        // W and I, and the switch beside the Canvas button, choose between writing over words and using the prototype.
        onPicking: contentOn && allowed.write ? setPicking : undefined,
        onShow: contentOn && allowed.write ? setShow : undefined,
        show,
        by: author ?? "",
        // Their changed words are marked while their version is shown, and not when it is the original.
        marks: contentOn && show && allowed.write,
        lines: content.lines,
        selected: contentOn && where ? keyOf(where) : null,
        focus: docOpen ? docFocus : revealed,
        section: shownSection,
        live: docOpen ? docLive : null,
        // Choosing words in the design hands the document's mark to them.
        onSelect: (next) => (
          setWhere(next),
          setDocFocus(null),
          setRevealed(null),
          next && setShow(true)
        ),
        onType: typeOver,
      }
    : null;
  // The pin goes down once the comment has somebody to be from (a share link asks first), with their face.
  const composingId = composing?.id;
  useEffect(() => {
    if (composingId && author)
      frameRef.current?.contentWindow?.postMessage(
        {
          type: "studio:review:pin",
          id: composingId,
          state: "show",
          name: author,
        },
        window.location.origin,
      );
  }, [composingId, author]);
  // Which phone it is shown on and how big: the one control of the toolbar kept besides comments.
  const [device, chooseDevice] = useDevice();
  const stage = useDocStage({ on: docOpen, switcher: contentOn && allowed.write, url: frameUrl, canvasOpen: flowOpen, onCanvasOpen: setFlowOpen, remembered: { device, onDevice: chooseDevice } });
  const [zoom, chooseZoom] = useZoom();
  const [inApp, chooseInApp] = useInApp();
  const [fit, chooseFit] = useFit();
  const [mode, setMode] = useState<"view" | "dev" | "edit" | "comment">("view");
  const [listing, setListing] = useState(false);
  const [naming, setNaming] = useState(false);
  // The column can be dragged or clicked out of the way, and full screen takes it too.
  const [hidden, setHidden] = useState(false);
  // With the document open, the handle puts the prototype away instead: the document takes the whole width.
  const [protoHidden, setProtoHidden] = useState(false);
  // How wide the prototype was when it began to be dragged away: it keeps that width and slides out under a clip that narrows, as the details column does.
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const hiding = useRef(false);
  const settle = useRef(0);
  const showPrototype = () => {
    hiding.current = false;
    setProtoHidden(false);
    // It comes back at the width it had, opening out from behind its clip, and is let go of once the room has opened (`--dur-standard`); at any other width it would be drawn small and grow.
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => setDragWidth(null), 500);
  };
  const [drag, setDrag] = useState(0);
  // Translations: a second copy beside the first, in its own language. The column goes while it is open, and comes back as it was.
  const [split, setSplit] = useState(false);
  const [second, setSecond] = useState<LanguageId>("en");
  const hiddenBefore = useRef(false);
  const toggleSplit = () => {
    if (!split) {
      hiddenBefore.current = hidden;
      setHidden(true);
    } else setHidden(hiddenBefore.current);
    setSplit(!split);
  };
  const sideUrl = useMemo(() => {
    if (!frameUrl) return null;
    const url = new URL(frameUrl, "http://studio.local");
    if (second === "en") url.searchParams.delete("lang");
    else url.searchParams.set("lang", second);
    return frameUrl.startsWith("http")
      ? url.toString()
      : `${url.pathname}${url.search}${url.hash}`;
  }, [frameUrl, second]);
  const [full, setFull] = useState(false);
  // Full screen is the prototype alone: nothing of the studio comes back over it.
  const { notify } = useStudioActions();
  const docKeys = useMemo(() => new Map(copy.sections.flatMap((group) => group.entries.map((entry) => [entry.index, entry.key] as const))), [copy.sections]);
  const docComments = useDocComments({
    slug,
    keys: docKeys,
    by: author ?? "",
    language,
    active: docShown && contentOn,
    onName: user.choose,
  });
  const shareDoc = () => {
    const link = `${publicOrigin()}/d/${token}${languages.length ? `?l=${languages.join(",")}` : ""}`;
    void navigator.clipboard.writeText(link).then(
      () => notify("Link to the doc copied"),
      () => notify("Couldn't copy the link. Try again.", true),
    );
  };
  const protoShut = docOpen && protoHidden && wide;
  const columnOpen = !((hidden || full || (flowOpen && !stage.noCanvas)) && wide);
  // Somebody has to say who they are before commenting, once, on this browser.
  const changeMode = (next: "view" | "dev" | "edit" | "comment") => {
    if (next === "comment") setTipOpen(false);
    if (next === "comment" && !user.name && !reviewer) {
      setNaming(true);
      return;
    }
    setMode(next);
  };

  const controlsProps = { offered, variants, variant, onVariant: setChosen, values, onValue: (id: string, value: string) => setPicked((now) => ({ ...now, [id]: value })) };
  const about = (
    <AboutPanel
      name={name}
      versionLabel={version.label}
      people={people}
      updatedAt={updatedAt}
      description={description}
      controls={controlsProps}
    />
  );

  const info = contentOn ? (
    <ContentPanel
      readOnly={!allowed.write}
      intro={role === "viewer" ? <AboutBody description={description} controls={controlsProps} /> : undefined}
      asked={reviewer ? (ask ?? { message: "" }) : undefined}
      people={people} updatedAt={updatedAt}
      columns={languages.length ? undefined : docColumns.columns}
      columnToggles={languages.length ? undefined : docColumns.toggles}
      onSection={languages.length ? undefined : showSection}
      sectionLink={(section) => sectionLink(token, section.find)}
      docComments={docComments}
      onShareDoc={shareDoc}
      title={name}
      versionLabel={version.label}
      languages={languages}
      language={language}
      lines={content.lines}
      selected={where}
      by={author ?? ""}
      show={show}
      onShow={setShow}
      onChange={content.change}
      onSelect={(next) => setWhere(next)}
      onReveal={setRevealed}
      onShowSection={(lines) => setShownSection((was) => ({ lines, nonce: (was?.nonce ?? 0) + 1 }))}
      error={content.error}
      view={view}
      onView={setView}
      copy={copy}
      onFocusLine={(line) => {
        setDocFocus(line);
        window.clearTimeout(cursorTimer.current);
        if (line === null) {
          seeking.current++;
          return;
        }
        setWhere(null);
        // A moment after the cursor settles on a line, the prototype is taken to the screen that shows it.
        cursorTimer.current = window.setTimeout(() => void goToLines([line], false), 250);
        // The canvas goes to the line too: it is found there by its words.
        const entry = copy.sections
          .flatMap((group) => group.entries)
          .find((one) => one.index === line);
        if (entry) setSectionFind([entry.value]);
      }}
      onText={writeLine}
      onLive={(words) =>
        setDocLive(
          words && {
            where: { line: words.line, selector: "", was: words.was },
            text: words.text,
          },
        )
      }
    />
  ) : request && reviewer ? (
    <ReviewPanel
      slug={slug}
      title={name}
      versionLabel={version.label}
      request={request}
      reviewer={reviewer}
      current={chosenAddress.split("?")[1] ?? ""}
      onSetup={showSetup}
    />
  ) : (
    about
  );

  // Someone viewing on a phone goes on to the prototype's own page, the real page rather than one in a frame (Safari's bars slide away
  // over it, and what is fixed or sticky in it stays where it would): its comment script lays the studio's layer over it for a press and
  // hold (see `ShareLayer`). A review, or a link for the copy, stays here.
  const ownPage = phone && role === "viewer" && !request && !stakeholder;
  useEffect(() => {
    if (ownPage) window.location.replace(`${address}&share=${encodeURIComponent(token)}`);
  }, [ownPage, address, token]);
  if (ownPage) return null;

  // On a phone the prototype is the page: its own screen, not a picture of one inside a page.
  if (phone) {
    return (
      <>
        <ScreenFrame
          src={frameUrl ?? address}
          title={`${name} ${version.label}`}
          frameRef={frameRef}
        />
        {held ? (
          <HoldMenu
            at={held.at}
            onClose={() => setHeld(null)}
            onControls={() => {
              setHeld(null);
              setAboutOpen(true);
            }}
            // The same tap that chose Comment opens the box, which is what lets the keyboard come up with it.
            onComment={() => {
              setComposing(held);
              setHeld(null);
            }}
          />
        ) : null}
        <PhoneComposer
          open={!!composing && !!author}
          author={author}
          onCancel={() => {
            if (composing) pin(composing.id, "remove");
            setComposing(null);
          }}
          onPost={async (text) => {
            if (!composing) return null;
            pin(composing.id, "saving");
            const result = await addSharedComment(token, {
              text,
              anchor: composing.anchor,
              variant: composing.variant,
              by: author,
              avatar: user.profileOf(author).avatar,
              review: request?.id,
            });
            if (!result.ok) {
              pin(composing.id, "show", author);
              return result.error;
            }
            pin(composing.id, "saved");
            if (request) window.dispatchEvent(new Event(REVIEW_COMMENTED));
            setComposing(null);
            return null;
          }}
        />
        {/* Opened from the prototype's press-and-hold menu (Controls), not from a button over it. Someone viewing gets the heading and a
            row for what can be changed, a page of its own; a review or the copy keeps its panel as it is. */}
        {info === about ? (
          <PagedSheet
            open={aboutOpen}
            onClose={() => setAboutOpen(false)}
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
        ) : (
          <AboutSheet
            open={aboutOpen}
            onClose={() => setAboutOpen(false)}
            label={`${request ? "Review of" : "About"} ${name}`}
          >
            <div className="flex flex-col gap-6">{info}</div>
          </AboutSheet>
        )}
        {welcome}
        {/* How to use it, said once, in the screen rather than in the prototype's own page. */}
        <HoldIntro open={introOpen} onClose={() => setIntroOpen(false)} does="to comment or open controls" />
      </>
    );
  }

  // Comments stand in a column on the right, on the page's ground, as they do beside a prototype in the studio (see `ShellFrame`); the page has no nav, so its rail is its own.
  const framed = !(full || (flowOpen && !stage.noCanvas));
  return (
    <ShellRailContext value={wide ? rail : null}>
    <div
      style={
        docOpen
          ? ({
              "--detail-side-width": protoShut
                ? "100%"
                : "var(--detail-doc-width)",
            } as React.CSSProperties)
          : undefined
      }
      className={`flex w-full flex-col gap-6 overflow-x-clip py-4 sm:px-8 ${full || (flowOpen && !stage.noCanvas) ? "max-lg:!p-0" : ""} lg:h-dvh lg:flex-row lg:transition-[padding] lg:duration-[var(--dur-standard)] lg:ease-[var(--curve-standard)] lg:gap-3 lg:bg-[var(--shell-ground)] ${full || (flowOpen && !stage.noCanvas) ? "lg:p-0" : "lg:p-3"}`}
    >
      {!request && columnOpen && !full && !protoShut ? (
        <ColumnHandle
          direction={docOpen ? "right" : "left"}
          // The column's width as the grip's own box measures it: the room less the page's 1rem margins, and half of that less half the gap.
          width={docOpen ? "calc(65% - 1.4625rem)" : undefined}
          offset={drag}
          // The prototype's width is taken as the grip is pressed, so it never has a frame at another width.
          onStart={() => docOpen && setDragWidth(tile.current?.offsetWidth ?? null)}
          onDrag={(offset) => {
            // A drag let go of short of hiding gives the width back; one that hides keeps it until the prototype is shown again.
            if (!offset && !hiding.current) setDragWidth(null);
            setDrag(offset);
          }}
          onHide={() => {
            if (docOpen) {
              hiding.current = true;
              // Put away by a click or a key, with no drag before it, the width is taken here.
              setDragWidth((now) => now ?? tile.current?.offsetWidth ?? null);
              setProtoHidden(true);
            } else setHidden(true);
          }}
          edge="1rem"
          vertical="inset-y-4"
        />
      ) : null}
      {!request && hidden && !full && wide ? (
        <RevealTab onShow={() => setHidden(false)} />
      ) : null}
      {protoShut && !full ? (
        <RevealTab
          side="right"
          label="Show prototype"
          onShow={showPrototype}
        />
      ) : null}
      <aside
        inert={!columnOpen}
        style={
          drag
            ? {
                width: `max(0px, calc(var(--detail-side-width) + ${drag}px))`,
                transition: "none",
              }
            : undefined
        }
        className={`stagger-in ${full || (flowOpen && !stage.noCanvas) ? "max-lg:hidden" : ""} min-w-0 px-5 sm:px-0 lg:flex lg:shrink-0 lg:transition-[width,margin,visibility] lg:duration-[var(--dur-standard)] lg:ease-[var(--curve-standard)] ${
          columnOpen
            ? "lg:w-[var(--detail-side-width)] lg:overflow-hidden"
            : full
              ? // Closed up like any other mode, but its panel stays drawn so it can come back over the prototype.
                "lg:relative lg:z-[var(--z-focus-mode)] lg:-mr-4 lg:w-0 lg:[transform:translateZ(0)] lg:[&>div]:border lg:[&>div]:border-border"
              : "invisible lg:-mr-4 lg:w-0 lg:overflow-hidden"
        }`}
      >
        {/* It travels left and fades as the column closes, at the same pace as the room opens for the prototype. */}
        <div
          style={
            drag && !docOpen
              ? { translate: `${drag}px 0`, transition: "none" }
              : undefined
          }
          // The box is as wide as its column at every moment, so as the column opens or closes for the document it travels with the prototype's edge, on the same timing and easing (the comments panel's); only a column being put away keeps the width it had, and slides.
          data-shut={protoShut ? "" : undefined}
          className={`group/doc flex min-w-0 flex-1 flex-col gap-6 ${docOpen || columnOpen ? "lg:w-full" : "lg:w-[var(--detail-side-width)]"} lg:flex-none lg:overflow-y-auto lg:[container-type:inline-size] lg:rounded-[var(--r-group)] lg:border lg:border-[var(--shell-border)] lg:bg-[var(--shell-body)] lg:p-8 lg:transition-[translate,opacity] lg:duration-[var(--dur-standard)] lg:ease-[var(--curve-standard)] ${columnOpen ? "" : "lg:-translate-x-full lg:opacity-0"}`}
        >
          {info}
        </div>
      </aside>

      {/* The clip: it narrows as the prototype is dragged away (or put away), and the prototype inside slides out of it at its own width. */}
      <div
        inert={protoShut}
        style={
          drag && docOpen && dragWidth
            ? {
                width: Math.max(0, dragWidth - drag),
                flex: "none",
                transition: "none",
              }
            : undefined
        }
        className={`flex min-w-0 flex-1 lg:min-h-0 lg:transition-[margin,opacity] lg:duration-[var(--dur-standard)] lg:ease-[var(--curve-standard)] ${dragWidth && docOpen ? "overflow-hidden" : ""} ${protoShut ? "lg:-ml-3 lg:opacity-0" : ""}`}
      >
        <div
          ref={tile}
          style={
            docOpen && dragWidth
              ? {
                  width: dragWidth,
                  flex: "none",
                  transition: "none",
                }
              : undefined
          }
          className={`stagger-in [--i:1] relative min-w-0 flex-1 lg:min-h-0 ${!full ? "lg:rounded-[var(--r-group)] lg:border lg:border-[var(--shell-border)] lg:bg-[var(--shell-body)]" : ""}`}
        >
          {finding > 0 || nowhere ? (
            <p role="status" className="pointer-events-none absolute inset-x-0 top-3 z-30 mx-auto w-fit rounded-[var(--r-full)] border border-border bg-surface px-3 py-1.5 text-12 text-foreground-muted">
              {finding > 0 ? "Finding it in the prototype…" : "Not shown in the prototype"}
            </p>
          ) : null}
          <PrototypeFrame
            url={stage.url ?? undefined}
            title={`${name} ${version.label}`}
            leading={stage.leading}
            noCanvas={stage.noCanvas}
            // The prototype is the narrow column while the document is open: the buttons on the left of its bar are one menu then.
            collapsed={
              docOpen && !request
                ? ({ comment }) => (
                    <BarMenu
                      items={[
                        { label: "Canvas", icon: <FlowIcon />, on: flowOpen, onSelect: () => setFlowOpen(!flowOpen) },
                        ...(contentUi?.onPicking
                          ? [
                              { label: "Write", icon: <WriteIcon />, on: contentUi.picking, onSelect: () => contentUi.onPicking?.(true) },
                              { label: "Interact", icon: <TapIcon />, on: !contentUi.picking, onSelect: () => contentUi.onPicking?.(false) },
                            ]
                          : []),
                        { label: "Doc", icon: <DocumentIcon />, on: true, onSelect: () => setView("lines") },
                        ...(comment ? [comment] : []),
                        ...(allowed.write
                          ? []
                          : [
                              ...(docs.claude ? [{ label: "Claude doc", icon: <DocumentIcon />, href: docs.claude }] : []),
                              ...(docs.notionCopy ? [{ label: "Notion page", icon: <DocumentIcon />, href: docs.notionCopy }] : []),
                              ...(docs.github ? [{ label: "GitHub", icon: <GithubIcon />, href: docs.github }] : []),
                            ]),
                      ]}
                      view={(done) => (
                        <ViewControls device={stage.device} zoom={zoom} fit={fit} fitted={null} inApp={inApp} onInApp={chooseInApp} onDevice={stage.onDevice} onZoom={chooseZoom} onFit={chooseFit} onDone={done} />
                      )}
                    />
                  )
                : undefined
            }
            center={
              languages.length && wide
                ? ({ scale, device: shown }) => {
                    const choices = ["en", ...languages];
                    const apart =
                      split && scale ? (shown ?? device).width * scale : 0;
                    const sideBySide = (
                      <IconButton
                        label="Side by side"
                        aria-pressed={split}
                        onClick={toggleSplit}
                        className={split ? controlOn : undefined}
                      >
                        <SideBySideIcon className="size-4" />
                      </IconButton>
                    );
                    return apart ? (
                      // Each prototype has its own dropdown, centred over it; the button sits between them. The row takes no room of its own, so the bar's sides keep theirs.
                      <div className="relative h-9 w-0">
                        <div
                          className="absolute left-1/2 top-0 flex -translate-x-1/2 items-center"
                          style={{ gap: SIDE_GAP }}
                        >
                          <div
                            className="flex justify-center transition-[width] duration-[var(--dur-standard)] ease-[var(--curve-spatial)]"
                            style={{ width: apart }}
                          >
                            <LanguageMenu only={choices} />
                          </div>
                          <div
                            className="flex justify-center transition-[width] duration-[var(--dur-standard)] ease-[var(--curve-spatial)]"
                            style={{ width: apart }}
                          >
                            <LanguageMenu
                              value={second}
                              onChange={setSecond}
                              only={choices}
                            />
                          </div>
                        </div>
                        <div className="absolute left-1/2 top-0 -translate-x-1/2">
                          {sideBySide}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <LanguageToggle locked={false} only={choices} />
                        {sideBySide}
                      </div>
                    );
                  }
                : stage.center
            }
            afterComments={
              <ViewMenu
                icon
                device={stage.device}
                zoom={zoom}
                fit={fit}
                fitted={null}
                inApp={inApp}
                onInApp={chooseInApp}
                onDevice={stage.onDevice}
                onZoom={chooseZoom}
                onFit={chooseFit}
                compact={docOpen}
              />
            }
            alongside={
              languages.length && wide && sideUrl
                ? { url: sideUrl, open: split }
                : null
            }
            device={stage.device}
            onDevice={stage.onDevice}
            zoom={zoom}
            fit={fit}
            inApp={inApp}
            comments={
              full
                ? undefined
                : {
                    slug,
                    version: versionKey,
                    // The one version there is: the list is built from the versions it is given, so without it the button counts comments the list never shows.
                    versions: [{ key: versionKey, version: version.label }],
                    variant: chosenAddress.split("?")[1] || undefined,
                    // Choosing a comment in the list takes the prototype to the variation it was left on, named in the list on a review.
                    onSetup: showSetup,
                    setupLabel: request
                      ? (setup) =>
                          variantOf(request.variants, setup)?.label ?? null
                      : undefined,
                  }
            }
            onPlace={followPlace}
            flow={request ? null : flow}
            variants={request ? null : variantsCanvas}
            readyForDev={version.readyForDev}
            handoffInspect={
              handoff
                ? {
                    elements: handoff.elements,
                    onSelect: setSection,
                    selection: section,
                  }
                : undefined
            }
            handoffSheet={
              handoff?.marks.length ? { marks: handoff.marks } : undefined
            }
            inspectPanel={
              handoff ? (
                <SelectionPanel
                  data={handoff}
                  selection={section}
                  onClose={() => setSection(null)}
                  onSelect={setSection}
                  variantLabel={(id) =>
                    [variantsCanvas?.flow, flow].flatMap(
                      (one) =>
                        one?.screens.find((screen) => screen.id === id)?.name ??
                        [],
                    )[0] ?? id
                  }
                  briefUrl={(target) =>
                    `${window.location.origin}/api/review/handoff/brief?${new URLSearchParams({ slug, version: version.url.split("/").pop() ?? "", token, target, ref: `${window.location.origin}${window.location.pathname}` })}`
                  }
                />
              ) : undefined
            }
            flowOpen={flowOpen}
            introQuiet={firstVisit && (!phone || !!request)}
            onFlowOpen={setFlowOpen}
            focusFind={focusFind}
            focusId={focusId}
            mode={mode}
            onMode={changeMode}
            listing={listing}
            onListing={setListing}
            fullscreen={full}
            bare={full}
            onFullscreen={(next) => {
              // The canvas is full screen itself, and its way out is in the bar that full screen takes away.
              if (flowOpen) return;
              setFull(next);
              if (next) hintFullscreen(notify);
              // Nothing is half-open when the studio's controls go.
              if (next) {
                setMode("view");
                setListing(false);
              }
            }}
            // A new tab, and a code for a phone. A review (`request`) has no tab to open; the code is left out for a writer, in full screen and for an engineer.
            // A review's code says which screen they are on, so the phone opens the same review at the same place.
            openMenu={
              request && (full || dev || (contentOn && allowed.write))
                ? undefined
                : ({ ghost }) => (
                    <OpenMenu
                      ghost={ghost}
                      href={request ? undefined : address}
                      qr={full || dev || (contentOn && allowed.write) ? undefined : { setup: request ? (chosenAddress.split("?")[1] ?? "") : undefined }}
                    />
                  )
            }
            content={contentUi}
            // A copywriting link (Content mode, always on there) is for writing: the prototype's other documents aren't offered.
            docs={
              request ? undefined : (
                <>
                  {/* The copy document: swaps the column beside the prototype to the document, which takes the larger share, and back. */}
                  {contentOn && copy.status !== "none" ? (
                    <IconButton label={docOpen ? "Hide doc" : "Doc"} aria-pressed={docOpen} className={docOpen ? controlOn : undefined} onClick={() => setView(docOpen ? "lines" : "doc")}>
                      <DocumentIcon />
                      Doc
                    </IconButton>
                  ) : null}
                  {allowed.write ? null : <SharedDocsMenu links={docs} />}
                </>
              )
            }
            minimal
            devLink={dev}
            shareToken={dev ? token : undefined}
            // The engineer's door gives the same link for an element as the studio does: the share link's own token is what opens it, as it opens the handoff.
            agentLink={
              dev
                ? async (loc, notes) =>
                    `${window.location.origin}/api/handoff/element?${new URLSearchParams({ slug, version: version.url.split("/").pop() ?? "", token, loc, ...(notes?.length ? { notes: notes.join(",") } : {}), ...(docs.github ? { github: docs.github.replace(/\/p\/.*$/, "") } : {}) })}`
                : undefined
            }
            writing={contentOn && allowed.write}
            submit={
              contentOn && allowed.submit ? (
                <Button
                  variant="primary"
                  // The bar's height (the icon buttons beside it), not a page button's.
                  className="!h-9 !px-3"
                  disabled={!waiting && !submitting}
                  loading={submitting}
                  onClick={() => void submitCopy()}
                >
                  {submitting
                    ? "Submitting"
                    : waiting
                      ? "Submit"
                      : submittedAll
                        ? "Submitted"
                        : "Submit"}
                </Button>
              ) : undefined
            }
          />
        </div>
      </div>

      {welcome}
      {request ? (
        <ReviewTip
          open={tipOpen}
          anchor={tile}
          onClose={() => setTipOpen(false)}
        />
      ) : null}

      {thanked ? (
        <ThanksDialog
          subtitle="Your copy has been submitted."
          onClose={() => setThanked(false)}
        />
      ) : null}

      <FindYourself
        open={
          naming ||
          (!!composing && !author) ||
          (wantContent && !author && allowed.write)
        }
        slug={slug}
        version={version.url.split("/").pop() ?? ""}
        token={review}
        onClose={() => {
          setNaming(false);
          setComposing(null);
        }}
        onChosen={() => {
          setNaming(false);
          // Suggesting opens as it is, on the person just found.
          if (wantContent) return;
          // A comment held on a phone carries on into its box; on a computer, comment mode opens.
          if (!composing) {
            setMode("comment");
            setListing(true);
          }
        }}
      />
      {/* Its 12px above and below are its own, so a panel only ever moves sideways; it takes the page's own margin on the right, so with the panel closed it takes no room, and open the page's own gap is the space between it and the prototype. */}
      <div ref={setRail} className={framed ? "hidden lg:-my-3 lg:-mr-3 lg:flex lg:py-3" : "hidden"} />
    </div>
    </ShellRailContext>
  );
}

/**
 * The prototype on a phone: a frame exactly the screen's size that scrolls itself, as the page does in a browser, so what is fixed to the
 * screen (a modal, a sticky button, a bar) is fixed to this screen. A frame as tall as the page, with the share page scrolling round it,
 * let Safari's bars collapse, but put the prototype's screen at the foot of the page and left iOS painting a very tall frame as it scrolled.
 */
function ScreenFrame({
  src,
  title,
  frameRef,
}: {
  src: string;
  title: string;
  frameRef: RefObject<HTMLIFrameElement | null>;
}) {
  // Safari draws the page under its bars, and with the prototype scrolling inside the frame they don't slide away: what shows under them is
  // this page's own background, near black in the dark theme. So this page takes the prototype's background, read from it (it is the same
  // origin), or white, a browser's default, if it sets none; and again whenever a page loads in the frame.
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return undefined;
    const root = document.documentElement.style;
    const body = document.body.style;
    const was = { root: root.backgroundColor, body: body.backgroundColor };
    const tint = () => {
      const win = el.contentWindow;
      const doc = el.contentDocument;
      if (!win || !doc?.body) return;
      const drawn = (value: string) => !!value && value !== "transparent" && !/,\s*0\)$/.test(value);
      const color = [win.getComputedStyle(doc.body).backgroundColor, win.getComputedStyle(doc.documentElement).backgroundColor].find(drawn) ?? "white";
      el.style.backgroundColor = color;
      root.backgroundColor = color;
      body.backgroundColor = color;
    };
    el.addEventListener("load", tint);
    tint();
    return () => {
      el.removeEventListener("load", tint);
      root.backgroundColor = was.root;
      body.backgroundColor = was.body;
    };
  }, [src, frameRef]);

  return (
    <iframe
      ref={frameRef}
      src={src}
      title={title}
      // A prototype may copy (a link, a code, the error overlay's Copy): the frame lets it write to the clipboard.
      allow="clipboard-write"
      className="fixed inset-0 block h-dvh w-full border-0 bg-surface"
    />
  );
}
