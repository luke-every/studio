"use client";

import { cameFrom } from "@/lib/came-from";
import { useUrlParam } from "@/lib/use-url-param";
import { useAddTemplate } from "@/components/prototype/add-template";
import { useEditComponent } from "@/components/prototype/use-fork";
import { CanvasNameMenu } from "@/components/prototype/canvas-name-menu";
import { usePrototypeServer } from "@/components/prototype/use-prototype-server";
import { CopyDocsMenu } from "@/components/prototype/copy-docs-menu";
import { useRouter } from "next/navigation";
import { DialogForm } from "@/components/ui/dialog-form";
import { ChevronRightIcon } from "@/components/shell/nav-icons";
import { ContentPanel } from "@/components/share/content-panel";
import type { ContentUi } from "@/components/prototype/content-layer";
import { studioContent, useContent } from "@/components/prototype/use-content";
import { awaitingReview, keyOf, newContentId, ownOption, type Where } from "@/lib/content";
import { IconButton } from "@/components/ui/button";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";

import { LanguageMenu } from "@/components/prototype/language-menu";
import { PhoneBars, PhoneControls, usePhoneBars, type PhoneOpenedIn } from "@/components/prototype/phone-controls";
import { HoldIntro, onceAfter } from "@/components/share/hold-intro";
import { PageHeading } from "@/components/share/page-heading";
import { collaborators } from "@/lib/registry/select";
import { setLanguage } from "@/lib/use-language";
import { useLiveParam } from "@/components/prototype/use-live-param";
import { ViewMenu } from "@/components/prototype/view-menu";
import { ControlsPanel, PagePicker, VariantPicker, VariantsDropdown } from "@/components/prototype/controls-panel";
import { useVersionVariants } from "@/components/prototype/use-version-variants";
import { usePrototypeControls } from "@/components/prototype/use-prototype-controls";
import { usePrototypeFlow } from "@/components/prototype/use-prototype-flow";
import { VersionMenu } from "@/components/prototype/version-menu";
import { hintFullscreen } from "@/lib/fullscreen-hint";
import { PrototypeFrame } from "@/components/ui/prototype-frame";
import { copyOrderOf } from "@/components/prototype/frame-page";
import { useLiveControls } from "@/components/prototype/use-live-controls";
import { applyControls, controlParams, controlsInWords, defaultValues, keepValid, splitQuery, variantControl, type ControlValues } from "@/lib/controls";
import { withParams, type Flow } from "@/lib/flow";
import { VARIANT_PARAM } from "@/lib/edits";
import { useStudioData, useStudioActions } from "@/lib/data/studio-store";
import { DEFAULT_DEVICE } from "@/lib/phone";
import { useDevice, useFit, useInApp, useZoom } from "@/lib/use-device";
import { SelectionPanel } from "@/components/handoff/part-panel";
import { useHandoffData } from "@/components/handoff/use-handoff-data";
import { useHandoffStatus } from "@/components/handoff/use-handoff-status";
import type { Selection } from "@/lib/handoff-selection";
import { makeFrameVariant, markHandoffComponent, removePage, renameFrameVariant, reviewToken, unmarkHandoffComponent } from "@/lib/registry/actions";
import { useUser } from "@/lib/use-user";
import type { Prototype, PrototypeVersion } from "@/lib/registry/types";
import { WorkflowButton, WorkflowPanel, WorkflowProvider } from "./ask-menu";
import { QA_PAGE_EVENT, readQaPage, writeQaPage } from "./qa-address";

// The review and what it draws its previews with are only loaded once it is opened.
const EMPTY_FLOW: Flow = { screens: [], edges: [] };

/**
 * A prototype.
 *
 * Three things, in order of how much they matter: the prototype itself, what
 * it is, and how it got here. Everything else that used to be on this page —
 * a status, a context note, a separate design question — was metadata nobody
 * filled in honestly, and an empty field reads worse than no field.
 *
 * Choosing a version swaps the frame to that version's own files. The choice
 * lives in the URL, so a link to a particular version is a link somebody
 * else can open.
 */
// The studio's own write of a variant to the prototype's studio.json is not news to the prototype: it reads nothing from the file, and reloading would redraw every screen.
let lastOwnWrite = 0;
const ownWriteRecent = () => Date.now() - lastOwnWrite < 20_000;

/** A variant of the main frame made in code; the screen shows as a placeholder while it is (see `makeFrameVariant`). Answers with what went wrong, or null. */
async function makeFrame(slug: string, from: string, label: string, setMaking: (now: { label: string; id?: string } | null) => void) {
  lastOwnWrite = Date.now();
  setMaking({ label });
  const result = await makeFrameVariant(slug, from, label);
  lastOwnWrite = Date.now();
  if (!result.ok) {
    setMaking(null);
    return result.error;
  }
  setMaking({ label: result.value.label, id: result.value.id });
  return null;
}
async function renameFrame(slug: string, id: string, name: string) {
  lastOwnWrite = Date.now();
  const result = await renameFrameVariant(slug, id, name);
  return result.ok ? null : result.error;
}

export function PrototypeDetail({ prototype }: { prototype: Prototype }) {
  const router = useRouter();
  // The workflow beside Share, drawn in the frame's side panel; a QA prototype has none.
  const [workflowOpen, setWorkflowOpen] = useState(false);
  const hasWorkflow = !prototype.slug.startsWith("qa-");
  const { repoUrl } = useStudioData();
  const { markOpened, notify } = useStudioActions();
  const [device, chooseDevice] = useDevice();
  const [zoom, chooseZoom] = useZoom();
  const [inApp, chooseInApp] = useInApp();
  const [fit, chooseFit] = useFit();
  // A prototype is opened in English.
  useEffect(() => setLanguage("en"), [prototype.slug]);
  const fromUrl = useUrlParam("v");
  const variantFromUrl = useUrlParam("variant");
  // Chosen by id, so renaming a version doesn't lose it.
  const [chosenId, setChosenId] = useState<string | null>(null);

  useEffect(() => {
    markOpened(prototype.slug);
  }, [markOpened, prototype.slug]);

  // The address bar is the source of truth for which version is on screen,
  // so a link to one is a link somebody else can open.
  const selected =
    prototype.versions.find((version) => version.id === chosenId) ??
    prototype.versions.find((version) => version.version === fromUrl) ??
    prototype.current;

  // The server coming up is the prototype coming up: its live version is shown, without a refresh of the page.
  const liveId = prototype.versions.find((version) => version.live && version.liveUrl)?.id ?? null;
  const [seenLive, setSeenLive] = useState(liveId);
  if (liveId !== seenLive) {
    setSeenLive(liveId);
    if (liveId) setChosenId(liveId);
  }

  const showInAddressBar = (version: PrototypeVersion) => {
    const url = new URL(window.location.href);
    if (version.id === prototype.current.id) url.searchParams.delete("v");
    else url.searchParams.set("v", version.version);
    window.history.replaceState(null, "", url);
  };

  const choose = (version: PrototypeVersion) => {
    setChosenId(version.id);
    // A variant belongs to the version it was made on.
    setVariantChoice({ id: version.id, variant: null });
    const url = new URL(window.location.href);
    url.searchParams.delete("variant");
    window.history.replaceState(null, "", url);
    showInAddressBar(version);
  };

  // What the prototype offers to adjust, if anything. The choices belong to
  // the version on screen, so switching version starts again from defaults.
  // When what it offers changes under it (its agent added, changed or deleted a variant), the frame is loaded again: what the page held of the old list (its own copy of
  // studio.json, and the listener that answers the studio) is not trusted to follow, and a page that broke on a variant that is gone has nothing to recover with.
  const [reload, setReload] = useState(0);
  const offered = usePrototypeControls(selected.url, selected.live ? { slug: prototype.slug } : undefined, () => {
    // The studio's own write of the variant (see `frameVariants`) is not news to the page: it reads nothing from the file, and reloading would redraw every screen.
    if (!ownWriteRecent()) setReload((count) => count + 1);
  });
  // Editing and dev mode take the page over: the side column steps aside for a panel next to the canvas.
  const [mode, setMode] = useState<"view" | "dev" | "edit" | "comment">("view");
  const [listing, setListing] = useState(false);
  const [picked, setPicked] = useState<{ id: string; values: ControlValues }>({ id: "", values: {} });
  const mine = keepValid(offered, picked.id === selected.id ? picked.values : {});
  const values = { ...defaultValues(offered), ...mine };
  // Variants made in the studio for this version, and the one being shown: the choice, else the address bar's, else none.
  const variants = useVersionVariants(selected.url);
  const [variantChoice, setVariantChoice] = useState<{ id: string; variant: string | null } | null>(null);
  const asked = variantChoice?.id === selected.id ? variantChoice.variant : variantFromUrl;
  const variant = variants.find((item) => item.id === asked)?.id ?? null;
  const chooseVariant = (next: string | null) => {
    setVariantChoice({ id: selected.id, variant: next });
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("variant", next);
    else url.searchParams.delete("variant");
    window.history.replaceState(null, "", url);
  };

  // A dev server that comes up while this page is open is what is being worked on, so the page goes to it, even from a version chosen by hand.
  // One that was already there when the page opened is not: the address bar's choice stands.
  const devVersion = prototype.versions.find((version) => version.live) ?? null;
  const hadLive = useRef(!!devVersion);
  const goTo = useRef(choose);
  useEffect(() => {
    goTo.current = choose;
  });
  // And one that goes away while it is what is on screen leaves the latest push to look at (a built working copy would otherwise stay, as a version nobody is serving).
  const latestPush = prototype.versions.find((version) => !version.live && !version.blank && version.version !== "v0.0") ?? null;
  const onWorkingCopy = selected.version === "v0.0";
  useEffect(() => {
    if (devVersion && !hadLive.current) goTo.current(devVersion);
    else if (!devVersion && hadLive.current && onWorkingCopy && latestPush) goTo.current(latestPush);
    hadLive.current = !!devVersion;
  }, [devVersion, onWorkingCopy, latestPush]);

  // Where the prototype has put itself, in its own address, beyond what its controls say: a quiz's step, say. Like the
  // choices, it belongs to the version on screen.
  const [place, setPlace] = useState<{ id: string; params: Record<string, string> }>({ id: "", params: {} });
  // A design QA's page (see `QaPageRow`) is kept on this machine per QA, so coming back opens on it, not on the root.
  const qaGo = useSyncExternalStore(
    (notify) => {
      window.addEventListener(QA_PAGE_EVENT, notify);
      window.addEventListener("storage", notify);
      return () => (window.removeEventListener(QA_PAGE_EVENT, notify), window.removeEventListener("storage", notify));
    },
    () => readQaPage(prototype.slug),
    () => "",
  );
  const placed = place.id === selected.id ? place.params : {};
  // Each Enter in the page field makes the address new, so the frame loads it again in place, as it does for a new path. (Starting the frame over instead left a blank one.)
  const [qaLoads, setQaLoads] = useState(0);
  const extra = qaGo ? { ...placed, go: qaGo, ...(qaLoads ? { "qa-load": String(qaLoads) } : {}) } : placed;
  const controlled = selected.url ? withParams(applyControls(selected.url, offered, values), extra) : undefined;
  // A project with no prototype yet has nothing to serve: its canvas opens on an address that is never loaded, with no screens.
  const canvasOnly = !!selected.blank;
  const editComponent = useEditComponent(prototype.slug, canvasOnly, (message) => notify(message, true));
  // A project's first template makes it a prototype; after that, a template is another page in the running prototype.
  const addTemplate = useAddTemplate(prototype.slug, canvasOnly || !!selected.live, !canvasOnly, (message) => notify(message, true));
  // The variant in the frame's address: the chosen one, or, once the page can change variant as it is, the one it was loaded with (it is told the rest).
  const addressVariant = useLiveParam(selected.url ? `${selected.url}|${reload}` : undefined, variant, "variant", "studio:variant");
  const withVariant = (url: string) => (addressVariant ? withParams(url, { [VARIANT_PARAM]: addressVariant }) : url);
  const address = controlled ? withVariant(controlled) : canvasOnly ? `/p/${prototype.slug}/v0-0` : undefined;

  // Comments are listed for the whole version; choosing one left on another setup puts the prototype in that setup.
  const showSetup = (setup: string) => {
    const { values: next, extra: rest } = splitQuery(setup, offered);
    setPicked({ id: selected.id, values: next });
    setPlace({ id: selected.id, params: rest });
    chooseVariant(new URLSearchParams(setup).get(VARIANT_PARAM));
  };
  // The prototype moved itself (docs/controls.md): the controls, the address and so every link and comment follow it.
  const followPlace = (search: string) => {
    if (!selected.url) return;
    const { values: next, extra: rest } = splitQuery(search, offered);
    const all = { ...defaultValues(offered), ...next };
    live.follow(withVariant(withParams(applyControls(selected.url, offered, all), rest)), { ...controlParams(offered, all), ...rest });
    setPicked({ id: selected.id, values: next });
    setPlace({ id: selected.id, params: rest });
  };
  // Whether the controls and variants a setup names are known yet; they load after the page does.
  const canShow = (setup?: string) => {
    if (!setup) return true;
    const known = new Set((offered?.controls ?? []).map((control) => control.param ?? control.id));
    const made = new Set(variants.map((item) => item.id));
    return [...new URLSearchParams(setup)].every(([key, value]) => (key === VARIANT_PARAM ? made.has(value) : known.has(key) || offered !== null));
  };
  const setupLabel = (setup?: string) => {
    if (!offered && !variants.length) return null;
    if (!setup) return "Baseline";
    const params = new URLSearchParams(setup);
    const parts = controlsInWords(setup, offered);
    const made = variants.find((item) => item.id === params.get(VARIANT_PARAM));
    if (made) parts.push(made.label);
    return parts.join(" · ") || "Baseline";
  };

  // The prototype's variants as a canvas of their own: one screen for each option of the control that picks between them,
  // each with the setup (see `Comment`) it is, so a comment left on one belongs to that variant.
  // A variant of the main frame being made: its code is copied on this machine, which takes a moment, so its screen is there at once as a placeholder (see `makeFrameVariant`).
  const [making, setMaking] = useState<{ label: string; id?: string } | null>(null);
  const frameControl = variantControl(offered);
  const pendingFrame = making && !(making.id && frameControl?.options.some((option) => option.value === making.id)) ? making : null;

  // The flow, when it has one, is looked at instead of the prototype; like a mode, it takes the side column's room.
  const fetchedFlow = usePrototypeFlow(canvasOnly ? undefined : address?.split("?")[0], selected.live ? { slug: prototype.slug } : undefined);
  const flow = canvasOnly ? EMPTY_FLOW : fetchedFlow;
  // Offered where the screens are the main frame and its variants, or the main frame alone: not where the prototype has a flow of its own, or other variants.
  const frameVariants =
    selected.live && selected.url && !(flow && flow.screens.length > 1) && (!frameControl || frameControl.id === "frame")
      ? {
          onDuplicate: async (screenId: string) => {
            if (pendingFrame) return null;
            const taken = new Set((frameControl?.options ?? []).map((option) => option.value));
            let next = 2;
            while (taken.has(`variant-${next}`)) next++;
            return makeFrame(prototype.slug, frameControl ? screenId : "original", `Variant ${next}`, setMaking);
          },
          onRename: renameFrame.bind(null, prototype.slug),
        }
      : null;
  const variantsCanvas = (() => {
    const control = frameControl;
    if (!selected.url || (!control && !frameVariants)) return null;
    const setups: Record<string, string> = {};
    const options = control?.options ?? [{ value: "original", label: "Original" }];
    const id = control?.id ?? "frame";
    const fallback = control?.default ?? "original";
    const screens = options.map((option) => {
      const query = applyControls(selected.url!, offered, { ...defaultValues(offered), ...mine, [id]: option.value }).split("?")[1] ?? "";
      setups[option.value] = query;
      return { id: option.value, name: option.label, params: option.value === fallback ? {} : { [control?.param ?? id]: option.value } } as Flow["screens"][number];
    });
    if (pendingFrame) screens.push({ id: pendingFrame.id ?? "making", name: pendingFrame.label, params: {}, pending: true });
    return { flow: { screens, edges: [] } satisfies Flow, setups };
  })();
  const [flowOpen, setFlowOpen] = useState(canvasOnly);
  // The prototype's dev server: what the name menu starts and stops, and what the canvas says when there is none to work with.
  const server = usePrototypeServer(prototype.slug, prototype.versions, notify);
  const noticed = useRef<string | null>(null);
  const { folder: hasApp, server: serverState, start: startServer } = server;
  // Never pushed, and not running: opening it starts its server, and the frame says it is preparing until the page can be loaded.
  const unpushed = !prototype.versions.some((version) => !version.live && !version.blank && version.version !== "v0.0") && !!selected.url?.endsWith("/v0-0");
  const [autoStarted, setAutoStarted] = useState<string | null>(null);
  const autoStarting = useRef<string | null>(null);
  useEffect(() => {
    if (!unpushed || !hasApp || serverState !== "stopped" || autoStarting.current === prototype.slug) return;
    autoStarting.current = prototype.slug;
    void startServer().then(() => setAutoStarted(prototype.slug));
  }, [unpushed, hasApp, serverState, prototype.slug, startServer]);
  const preparing = unpushed && hasApp && (serverState === "starting" || (serverState === "stopped" && autoStarted !== prototype.slug));
  useEffect(() => {
    if (!flowOpen || !hasApp || serverState !== "stopped" || noticed.current === prototype.slug) return;
    noticed.current = prototype.slug;
    notify("This prototype isn't running", false, { label: "Start", onPress: startServer });
  }, [flowOpen, hasApp, serverState, prototype.slug, notify, startServer]);
  const [deletingPage, setDeletingPage] = useState<{ id: string; name: string } | null>(null);
  // A link into the canvas (`?canvas=1&find=…`, as the copy docs carry): it opens the canvas once, zoomed to the section the lines belong to.
  const canvasParam = useUrlParam("canvas");
  const findParam = useUrlParam("find");
  const focusFind = useMemo(() => (findParam ? findParam.split("|").filter(Boolean) : undefined), [findParam]);
  // `focus=<id>`: a screen or a flow on the canvas, selected and brought into view (the link in a canvas's right-click menu).
  const focusId = useUrlParam("focus") ?? undefined;
  const openedByLink = useRef(false);
  useEffect(() => {
    if ((canvasParam === null && !focusId) || !address || openedByLink.current) return;
    openedByLink.current = true;
    setFlowOpen(true);
  }, [canvasParam, focusId, address]);
  // A link to a review's feedback (`?comments=1`): it opens the prototype with its comments, the list beside it, once.
  const commentsParam = useUrlParam("comments");
  const commentsOpened = useRef(false);
  useEffect(() => {
    if (commentsParam === null || commentsOpened.current) return;
    commentsOpened.current = true;
    setMode("comment");
    setListing(true);
  }, [commentsParam]);
  // The canvas is in the address while it is open, so a refresh opens it again. Nothing is taken out of the address before it has been open:
  // a link carrying `?canvas=1` is still waiting to be read.
  const wasOpen = useRef(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (flowOpen) {
      wasOpen.current = true;
      if (url.searchParams.get("canvas") !== null) return;
      url.searchParams.set("canvas", "1");
    } else if (wasOpen.current) {
      wasOpen.current = false;
      url.searchParams.delete("canvas");
      url.searchParams.delete("find");
      url.searchParams.delete("focus");
    } else return;
    window.history.replaceState(null, "", url);
  }, [flowOpen]);
  const showingFlow = flowOpen && !!address;
  // What the iframe is given: the address with `studio=1`, held still once the prototype can take control changes as messages.
  const live = useLiveControls(address, `${selected.url}|${addressVariant ?? ""}|${reload}`, { ...controlParams(offered, values), ...extra }, showingFlow);
  const frameUrl = live.src;
  // Commenting with the list (the comment button, or C) brings the list over the prototype, so the controls step aside.
  const side = (mode === "view" || (mode === "comment" && !listing)) && !showingFlow;
  // Full screen: the nav goes and the prototype fills the window.
  // The canvas is always looked at this way, whatever the choice was: closing it puts things back as they were.
  const [focusChoice, setFocus] = useState(false);
  // Command-period, as in Figma: everything but the prototype goes, and comes back the same way.
  const [bare, setBare] = useState(false);
  // `?phone=1` (a tile on Live, on a phone): the prototype alone, filling the screen, with a handle at the edge for everything else.
  const phone = useUrlParam("phone") !== null;
  // What it is opened in on that phone: the browser, or Instagram's bars drawn round it (the prototype laid out between them).
  const [openedIn, setOpenedIn] = useState<PhoneOpenedIn>("browser");
  const phoneBars = usePhoneBars(phone ? openedIn : "browser");
  // Its controls, opened by pressing and holding the prototype.
  const [phoneControls, setPhoneControls] = useState(false);
  // And the first time on this phone, how to open them.
  const [holdIntro, setHoldIntro] = useState(false);
  useEffect(() => (phone ? onceAfter("studio.phone.intro", () => setHoldIntro(true)) : undefined), [phone]);
  const focus = focusChoice || showingFlow || bare || phone;
  // Full screen is the prototype alone: no bar, no controls, no pins. Command-period is the same without leaving the window.
  const hideAll = bare || focusChoice || phone;
  // The nav is the shell's, so it is told through the document: it slides up out of the way while the page below grows into its place.
  useEffect(() => {
    document.documentElement.toggleAttribute("data-fullscreen", focus);
    return () => document.documentElement.removeAttribute("data-fullscreen");
  }, [focus]);
  // The canvas is the window's own: the shell's body drops its room, corners and line for it, and takes them back when it closes.
  useEffect(() => {
    document.documentElement.toggleAttribute("data-canvas", showingFlow);
    return () => document.documentElement.removeAttribute("data-canvas");
  }, [showingFlow]);

  // Asked every few seconds on a running prototype (see the hook).
  const handoffStatus = useHandoffStatus(prototype.slug, selected.key, false);
  // With a handoff, whatever is picked on the canvas (a design, or a section of its code) gets a link and a brief for an agent, in the side panel.
  // Components marked here show at once, without waiting for the next time the handoff is asked for.
  const [markedAt, setMarkedAt] = useState(0);
  const handoffData = useHandoffData(prototype.slug, selected.key, !!handoffStatus, `${JSON.stringify(handoffStatus)}|${markedAt}`);
  const { name: me } = useUser();
  // Content mode: writing the copy in the design and handing it in (see `ContentPanel`). Only on a pushed version, whose words carry the tags that say which line they are.
  const [wantContent, setWantContent] = useState(false);
  const [picking, setPicking] = useState(true);
  const [marks, setMarks] = useState(true);
  const [show, setShow] = useState(true);
  const [where, setWhere] = useState<Where | null>(null);
  const pushed = !!selected.url && !selected.live;
  const contentOn = wantContent && pushed && !showingFlow;
  const by = me || "Someone";
  // A link from a notification (`?content=1`) opens Content mode.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address can only be read once the page is there
    if (new URLSearchParams(window.location.search).get("content") === "1") setWantContent(true);
  }, []);
  const contentApi = useMemo(() => studioContent(prototype.slug, selected.key), [prototype.slug, selected.key]);
  // What has been suggested is only read here (for the count of what waits): the version is drawn with it only in Content mode, and never as the copy. Whoever looks
  // after the copy sees the prototype's own words until they take a suggestion, their own suggestions included.
  const ownVersion = pushed && !showingFlow;
  const content = useContent(contentApi, by, ownVersion);
  // Words handed in that nobody has taken yet.
  const waiting = awaitingReview(content.lines).length;
  const typeOver = (at: Where, text: string) => {
    const line = content.lines.find((one) => keyOf(one) === keyOf(at));
    const typed = text.trim();
    // Nothing is changed by clearing the words, or by typing what they already say.
    if (!typed || (!line && typed === at.was.trim())) return;
    content.change({ kind: "suggest", ...at, id: newContentId(), option: line ? ownOption(line, by)?.id : undefined, text });
  };
  const contentUi: ContentUi | null = contentOn
    ? {
        picking: contentOn && picking && mode === "view",
        show,
        by: by,
        marks: contentOn && marks,
        lines: content.lines,
        selected: contentOn && where ? keyOf(where) : null,
        onSelect: (next) => (setWhere(next), next && setShow(true)),
        onType: typeOver,
      }
    : null;
  const markers = handoffData && (!handoffStatus?.signedBy || selected.live)
    ? {
        onMark: async (mark: Parameters<typeof markHandoffComponent>[0]["mark"]) => {
          const result = await markHandoffComponent({ slug: prototype.slug, key: selected.key, mark, by: me ?? "" });
          if (!result.ok) notify(result.error, true);
          setMarkedAt((n) => n + 1);
        },
        onUnmark: async (id: string) => {
          const result = await unmarkHandoffComponent({ slug: prototype.slug, key: selected.key, id });
          if (!result.ok) notify(result.error, true);
          setMarkedAt((n) => n + 1);
        },
      }
    : undefined;
  const [pickedSection, setPickedSection] = useState<Selection | null>(null);
  const folder = (selected.url ?? "").split("/").pop() ?? "";

  // The same in the prototype's bar and the canvas's: the copy document, its settings, and the Content mode toggle.
  // On the live version the doc is the latest pushed version's: there is no Content mode there, and what is suggested belongs to the pushed words.
  const lastPushed = prototype.versions.find((one) => !one.live && !one.blank && one.url);
  const docsContent = pushed
    ? { on: wantContent, waiting, onToggle: () => (setWantContent((now) => !now), setWhere(null)), version: selected.key, by }
    : selected.live && lastPushed
      ? { on: false, waiting: 0, version: lastPushed.key, by }
      : // Never pushed: the doc is the live version's own words, in the order Map copy order last read from its page.
        selected.live
        ? { on: false, waiting: 0, version: selected.key, by, label: "Live" }
        : undefined;

  // Map copy order: the live prototype's frame on screen (the biggest one showing it, so the prototype rather than a canvas screen), read as drawn.
  const readLiveOrder = async () => {
    // By its port: the studio frames the dev server under whichever name the studio itself was opened by.
    const port = selected.liveUrl ? new URL(selected.liveUrl).port : null;
    const frames = [...document.querySelectorAll("iframe")].filter((frame) => {
      try {
        return !!port && new URL(frame.src, window.location.href).port === port && frame.getBoundingClientRect().width > 0;
      } catch {
        return false;
      }
    });
    const area = (frame: HTMLIFrameElement) => frame.getBoundingClientRect().width * frame.getBoundingClientRect().height;
    const frame = frames.sort((a, b) => area(b) - area(a))[0];
    return frame ? copyOrderOf(frame) : null;
  };

  const githubUrl = repoUrl && selected.url ? `${repoUrl}/p/${selected.url.replace(/^\/p\//, "")}${selected.source ? "/_source" : ""}` : undefined;

  // The page this was opened from, not one step back in the browser's history: the prototype's own screens are in that history too.
  const goBack = () => {
    const from = cameFrom();
    router.push(from && !from.startsWith(`/prototypes/${prototype.slug}`) ? from : prototype.teamSlug ? `/teams/${prototype.teamSlug}` : "/");
  };

  // There is no top bar on this page: the way back is the first thing on the bar, ahead of the version.
  const back = (
    <IconButton
      label="Back"
      tooltipAlign="start"
      onClick={goBack}
    >
      <ChevronRightIcon className="size-4 rotate-180" />
    </IconButton>
  );

  const versionMenu = (
    <VersionMenu
      slug={prototype.slug}
      versions={prototype.versions}
      selectedId={selected.id}
      onSelect={choose}
      page={
        prototype.slug.startsWith("qa-")
          ? {
              value: extra.go ?? "",
              // Enter loads the page again even when the path is the one already open.
              onApply: (go) => (writeQaPage(prototype.slug, go), setQaLoads((count) => count + 1)),
            }
          : undefined
      }
    />
  );

  // The variants and the controls the prototype offers: a block beside it on a wide screen, a dropdown at its foot on a phone.
  const picker = variantControl(offered);
  const variantsLabel = variants.length
    ? (variants.find((item) => item.id === variant)?.label ?? "Baseline")
    : picker
      ? (picker.options.find((option) => option.value === values[picker.id])?.label ?? picker.options[0].label)
      : "Options";
  // A page added to the prototype is a screen of its flow that opens a route of its own (`go`): it is chosen here, and the frame is loaded on it.
  const pages = (fetchedFlow?.screens ?? []).filter((screen) => Object.keys(screen.params).every((key) => key === "go"));
  const pageNow = pages.find((screen) => (screen.params.go ?? "") === (placed.go ?? ""))?.id ?? pages[0]?.id ?? "";
  const choosePage = (id: string) => {
    const go = pages.find((screen) => screen.id === id)?.params.go;
    setPlace({ id: selected.id, params: go ? { ...placed, go } : Object.fromEntries(Object.entries(placed).filter(([key]) => key !== "go")) });
    // The page it is on is not the address's to change while it is live: it is loaded again on the new one.
    setReload((count) => count + 1);
  };
  const options =
    offered || variants.length || pages.length > 1 ? (
      <>
        {pages.length > 1 ? <PagePicker pages={pages.map((screen) => ({ id: screen.id, label: screen.name }))} value={pageNow} onChange={choosePage} /> : null}
        {variants.length ? <VariantPicker variants={variants} value={variant} onChange={chooseVariant} /> : null}
        {offered ? (
          <ControlsPanel controls={offered} values={values} onChange={(id, value) => setPicked({ id: selected.id, values: { ...mine, [id]: value } })} />
        ) : null}
      </>
    ) : null;

  // Two columns that always fit the window; whatever is bigger scrolls inside its own column.
  return (
    <div
      className={`flex w-full flex-col gap-6 pb-4 pt-4 sm:px-4 lg:p-0 ${hideAll || showingFlow ? "max-lg:!p-0" : ""} lg:relative lg:gap-4 lg:transition-[height,padding] lg:duration-[var(--dur-standard)] lg:ease-[var(--curve-standard)] overflow-x-clip lg:items-stretch ${
        focus ? "lg:h-dvh lg:p-0" : "lg:h-dvh"
      }`}
    >

      <div
        className="stagger-in [--i:0] min-w-0 flex-1 lg:min-h-0"
        // Opened in Instagram on a phone: the prototype has the screen less Instagram's bars, which are drawn over the room left for them.
        style={
          phoneBars.top
            ? ({ paddingTop: phoneBars.top, paddingBottom: phoneBars.bottom, "--bare-height": `calc(100dvh - ${phoneBars.top + phoneBars.bottom}px)` } as CSSProperties)
            : undefined
        }
      >
        <WithWorkflow on={hasWorkflow} prototype={prototype} version={selected.live ? "" : selected.version} open={workflowOpen}>
        <PrototypeFrame
          // Back, then the prototype's name with its menu, then the canvas and the docs.
          leading={
            <div className="flex items-center gap-2">
              {back}
              {/* The same name and menu as the canvas bar: versions, rename, move, delete. A design QA's build keeps its plain version list. */}
              {prototype.slug.startsWith("qa-") ? versionMenu : <CanvasNameMenu prototype={prototype} selected={selected} onSelect={choose} variant="secondary" control={server} />}
              {/* A design QA's build beside any prototype (see `CompareView`); its folder's name is what follows `qa-` in the slug. */}
              {prototype.slug.startsWith("qa-") ? <IconButton href={`/design-qa/${prototype.slug.slice(3)}/compare`}>Compare</IconButton> : null}
            </div>
          }
          url={frameUrl}
          preparing={preparing}
          reload={reload}
          openUrl={address}
          content={contentUi}
          docs={!prototype.slug.startsWith("qa-") ? <CopyDocsMenu slug={prototype.slug} name={prototype.name} githubUrl={githubUrl} notionUrl={prototype.notionUrl} content={docsContent} readOrder={selected.live ? readLiveOrder : undefined} /> : undefined}
          canvasName={({ onExport }) => <CanvasNameMenu prototype={prototype} selected={selected} onSelect={choose} onCanvas onExport={onExport} control={server} />}
          device={device}
          onDevice={chooseDevice}
          zoom={zoom}
          fit={fit}
          inApp={inApp}
          center={({ scale, device: shown }) => (
            <>
              <ViewMenu device={shown ?? device} zoom={zoom} fit={fit} fitted={scale} inApp={inApp} onInApp={chooseInApp} onDevice={chooseDevice} onZoom={chooseZoom} onFit={chooseFit} />
              {selected.live ? <LanguageMenu /> : null}
            </>
          )}
          // The tile's picture is of the default phone and setup, so it is only
          // the placeholder while the prototype is shown that way.
          poster={
            // A running working copy has no picture to wait behind: its page is there, and the one the studio took may be old or broken.
            selected.url && !selected.live && address === selected.url && device.id === DEFAULT_DEVICE.id
              ? `${selected.url}/studio-preview.jpg`
              : undefined
          }
          // A live version has no version to save: its edits are only a preview on the running page.
          edit={selected.live ? { slug: prototype.slug, versionId: selected.id, live: true } : { slug: prototype.slug, versionId: selected.id, variantId: variant ?? undefined }}
          // A live version's comments are kept in its own folder on this machine, not pushed anywhere (see `registry/comments.ts`).
          comments={{ slug: prototype.slug, version: selected.key, versions: prototype.versions.map(({ key, version, live }) => ({ key, version: live ? "Live" : version })), onVersion: (key) => { const next = prototype.versions.find((item) => item.key === key); if (next) choose(next); }, variant: address?.split("?")[1] || undefined, onSetup: showSetup, canShow, setupLabel }}
          onPlace={followPlace}
          flow={flow}
          variants={variantsCanvas}
          frameVariants={frameVariants}
          canvasControls={offered ? { controls: offered, values, onChange: (id, value) => setPicked({ id: selected.id, values: { ...mine, [id]: value } }) } : null}
          readyForDev={!!selected.readyForDev}
          handoffInspect={handoffData ? { elements: handoffData.elements, onSelect: setPickedSection, selection: pickedSection } : undefined}
          handoffSheet={handoffData?.marks.length ? { marks: handoffData.marks } : undefined}
          inspecting={!!pickedSection}
          inspectInPanel
          inspectPanel={
            handoffData ? (
              <SelectionPanel
                bare
                data={handoffData}
                selection={pickedSection}
                onClose={() => setPickedSection(null)}
                onSelect={setPickedSection}
                marks={markers}
                variantLabel={(id) => [variantsCanvas?.flow, flow].flatMap((one) => one?.screens.find((screen) => screen.id === id)?.name ?? [])[0] ?? id}
                briefUrl={async (target) => {
                  const minted = await reviewToken(prototype.slug, folder);
                  if (!minted.ok) throw new Error(minted.error);
                  return `${window.location.origin}/api/review/handoff/brief?${new URLSearchParams({ slug: prototype.slug, version: folder, token: minted.value, target })}`;
                }}
              />
            ) : undefined
          }
          flowOpen={flowOpen || canvasOnly}
          forkBase={prototype.versions.find((one) => one.live)?.liveUrl}
          agentLink={async (loc, notes) => {
            const minted = await reviewToken(prototype.slug, folder, true);
            if (!minted.ok) throw new Error(minted.error);
            return `${window.location.origin}/api/handoff/element?${new URLSearchParams({ slug: prototype.slug, version: folder, token: minted.value, loc, ...(notes?.length ? { notes: notes.join(",") } : {}), ...(githubUrl ? { github: githubUrl.replace(/\/p\/.*$/, "") } : {}) })}`;
          }}
          addTemplate={addTemplate}
          onDeletePage={selected.live ? setDeletingPage : undefined}
          editComponent={editComponent}
          focusFind={focusFind}
          focusId={focusId}
          // A project's canvas is the whole page, so closing it leaves, back to where it was opened from.
          onFlowOpen={(open) => (canvasOnly && !open ? goBack() : setFlowOpen(open))}
          mode={mode}
          onMode={setMode}
          listing={listing}
          onListing={setListing}
          fullscreen={focus}
          bare={hideAll}
          onHold={phone ? () => setPhoneControls(true) : undefined}
          onBare={(next) => {
            setBare(next);
            // Leaving the bare view (Escape, command-period) leaves full screen too, which hides the same things.
            if (!next) {
              setFocus(false);
            }
          }}
          onFullscreen={(next) => {
            // On the canvas it is full screen already, and a choice made there would only show once it is closed.
            if (showingFlow) return;
            setFocus(next);
            if (next) hintFullscreen(notify);
          }}
          title={`${prototype.name} ${selected.version}`}
          share={{ slug: prototype.slug }}
          review={
            hasWorkflow ? <WorkflowButton open={workflowOpen} onToggle={() => setWorkflowOpen((now) => !now)} /> : undefined
          }
          workflow={hasWorkflow ? { open: workflowOpen, panel: <WorkflowPanel />, onClose: () => setWorkflowOpen(false) } : undefined}
          side={
            contentOn && !focus ? (
              <ContentPanel title={prototype.name} versionLabel={selected.version} lines={content.lines} selected={where} by={by} picking={picking} onPicking={setPicking} show={show} onShow={setShow} marks={marks} onMarks={setMarks} onChange={content.change} onSelect={(next) => setWhere(next)} error={content.error} />
            ) : side && !focus && options ? <div className="flex flex-col gap-6 rounded-[var(--r-control)] border border-border p-4">{options}</div> : undefined
          }
          bottom={options ? <VariantsDropdown label={variantsLabel}>{options}</VariantsDropdown> : undefined}
        />
        </WithWorkflow>
        {phone ? (
          <>
            <PhoneBars openedIn={openedIn} />
            <HoldIntro open={holdIntro} onClose={() => setHoldIntro(false)} does="to open controls" />
            <PhoneControls
              open={phoneControls}
              onClose={() => setPhoneControls(false)}
              label={`About ${prototype.name}`}
              heading={
                <PageHeading
                  name={prototype.name}
                  versionLabel={selected.live ? "Live" : selected.version}
                  people={collaborators(prototype)}
                  updatedAt={prototype.updatedAt}
                />
              }
              onCloseProto={goBack}
              onReload={() => setReload((count) => count + 1)}
              safariUrl={address}
              openedIn={openedIn}
              onOpenedIn={setOpenedIn}
              options={options}
              optionsValue={variantsLabel}
              languages={!!selected.live}
              versions={
                prototype.versions.length > 1
                  ? {
                      items: prototype.versions.map((one) => ({ id: one.id, label: one.live ? "Live" : one.version })),
                      selected: selected.id,
                      onSelect: (id) => {
                        const next = prototype.versions.find((one) => one.id === id);
                        if (next) choose(next);
                      },
                    }
                  : undefined
              }
            />
          </>
        ) : null}
        {deletingPage ? (
          <DialogForm
            title={`Delete “${deletingPage.name}”?`}
            description="This page is removed from the prototype. Its folder moves to the Trash."
            submitLabel="Delete"
            busyLabel="Deleting…"
            destructive
            onClose={() => setDeletingPage(null)}
            onSubmit={async () => {
              const result = await removePage({ slug: prototype.slug, screenId: deletingPage.id });
              if (!result.ok) return result.error;
              notify(`Deleted ${deletingPage.name}`);
              return null;
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

const listenToHash = (listener: () => void) => {
  window.addEventListener("hashchange", listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener("hashchange", listener);
    window.removeEventListener("popstate", listener);
  };
};

/** The address's hash, read the same way as its parameters (see `useUrlParam`): empty on the server, so the page stays prerendered. */
/** The workflow's data and dialogs around the frame, for a prototype that has one. */
function WithWorkflow({ on, children, ...props }: { on: boolean; prototype: Prototype; version: string; open: boolean; children: ReactNode }) {
  return on ? <WorkflowProvider {...props}>{children}</WorkflowProvider> : <>{children}</>;
}

export function useUrlHash() {
  return useSyncExternalStore(listenToHash, () => window.location.hash.slice(1), () => "");
}

/** Sets the address's hash without a history entry or a jump, and says so to `useUrlHash`. */
export function setUrlHash(hash: string) {
  const url = new URL(window.location.href);
  url.hash = hash;
  window.history.replaceState(null, "", url);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

