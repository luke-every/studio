"use client";

import { useState, type ReactNode } from "react";

import { ArrowIcon, CheckIcon, CloseIcon, EyeIcon, PencilIcon, PlusIcon, SearchIcon, TrashIcon } from "@/components/shell/nav-icons";
import { Button, IconButton } from "@/components/ui/button";
import { CheckMark } from "@/components/ui/check-mark";
import { ModalPanel } from "@/components/motion";
import { Chip, Dot, type Tone } from "@/components/ui/chip";
import { DialogCard, dialogClass, fieldClass } from "@/components/ui/dialog-form";
import { Toggle } from "@/components/ui/toggle";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { ConfirmPopover } from "@/components/ui/confirm-popover";
import { LinkedText } from "@/components/ui/linked-text";
import { menuItem } from "@/components/ui/menu-item";
import { Stamp } from "@/components/ui/stamp";
import { Tip } from "@/components/ui/tip";
import { Toast } from "@/components/ui/toast";
import { ModalStep, StatusStep, stepsPanelClass } from "@/components/motion/motion-step-modal";
import { MotionPopover } from "@/components/motion/motion-popover";
import { AlignGrid, Check, Choice, ColorField, ColourField, Glyph, NumberField, PanelButton, PanelTitle, PresetMenu, Row, Section, SelectField, SizeField, TokenField, type TokenOption } from "@/components/prototype/edit-fields";
import { PanelEmpty } from "@/components/prototype/panel-empty";
import { KindChip, KindPicker } from "@/components/prototype/comment-kind";
import { LikeButton } from "@/components/prototype/comment-like";
import { CommentCard, Composer, Pin, Replies, ResolveToggle } from "@/components/prototype/comment-parts";
import type { Comment, CommentKind } from "@/lib/comments";
import { LayersPanel, type LayerRow } from "@/components/prototype/layers-panel";
import { PagePanel } from "@/components/prototype/page-panel";
import { NotesPanel } from "@/components/prototype/notes-panel";
import { ControlsPanel } from "@/components/prototype/controls-panel";
import { CommentsPanel } from "@/components/prototype/comments-panel";
import { createHoverStore } from "@/lib/hover-store";
import type { CanvasPage } from "@/lib/canvas-saved";
import type { Controls } from "@/lib/controls";
import { BunchPanel, FramePanel, MultiPanel, type MultiTarget } from "@/components/prototype/frame-panel";
import { ComponentsPanel } from "@/components/prototype/components-panel";
import type { CanvasFrame } from "@/lib/canvas-saved";
import { ViewMenu } from "@/components/prototype/view-menu";
import { DEVICES, IN_APPS } from "@/lib/phone";
import { Logo } from "@/components/shell/logo";
import { UnreadBadge } from "@/components/shell/notifications-menu";
import { STUDIO_STAGE } from "./stage-studio";
import { ThemeRow } from "@/components/shell/theme-row";
import { AvatarStack, UserAvatar } from "@/components/shell/user-avatar";

/** An icon by name, since a prop that comes in the address can't be an element. */
const ICONS: Record<string, ReactNode> = {
  plus: <PlusIcon />,
  close: <CloseIcon />,
  check: <CheckIcon />,
  search: <SearchIcon />,
  pencil: <PencilIcon />,
  trash: <TrashIcon />,
  eye: <EyeIcon />,
  arrow: <ArrowIcon />,
};
/** The names an `icon` prop can take, for the Components page's dropdown ("" is none). */
const ICON_NAMES = ["", ...Object.keys(ICONS)];
const icon = (name: unknown) => (typeof name === "string" ? ICONS[name] : undefined);

type Props = Record<string, unknown>;
export type StageEntry = {
  /** Matches `STUDIO_COMPONENTS` (`lib/design-system/components.ts`). */
  id: string;
  /** What it starts with: the baseline, so it is something as soon as it is placed. The canvas lays its own props over these. */
  props: Props;
  /** What a prop can be, where the component's own file doesn't say (an icon is a name here). */
  options?: Record<string, string[]>;
  /** Drawn over the page, out of its place (a card on the window), so the overview shows its name and not the card. */
  floating?: boolean;
  render: (props: Props) => ReactNode;
};

/** A toggle keeps its own choice, as it does where it is used; the stage only says which it begins on. */
function StageToggle({ value, options, label }: { value?: string; options: { id: string; label: string }[]; label: string }) {
  const [chosen, setChosen] = useState(value ?? options[0]?.id ?? "");
  return <Toggle value={chosen} onChange={setChosen} options={options} label={label} />;
}

/** A value kept here, as the app keeps it where the component is used. */
function Hold<T>({ start, children }: { start: T; children: (value: T, set: (next: T) => void) => ReactNode }) {
  const [value, set] = useState(start);
  return <>{children(value, set)}</>;
}

/** The width and ground of the side panel, which is where every panel field lives. */
const PanelFrame = ({ children }: { children: ReactNode }) => <div className="w-72 border border-border bg-surface">{children}</div>;

/** A comment to show, with only what a card reads. */
const sample = (over: Partial<Comment> = {}): Comment => ({
  id: "sample",
  n: 3,
  author: { login: "luke", name: "Luke" },
  at: "2026-11-20T09:30:00Z",
  text: "Could the button sit closer to the heading?",
  anchor: { screen: "home", selector: null, x: 0.5, y: 0.5, fx: 0.5, fy: 0.5 },
  ...over,
});
const TOKENS: TokenOption[] = [
  { key: "background", label: "Background", css: "var(--background)", hex: "#ffffff" },
  { key: "surface", label: "Surface", css: "var(--surface)", hex: "#f7f7f5" },
  { key: "accent", label: "Accent", css: "var(--accent)", hex: "#111111" },
];
/** A side panel: its width, and a height for the lists that scroll in it. */
const PanelBox = ({ children }: { children: ReactNode }) => <div className="flex h-96 w-72 flex-col overflow-hidden border border-border bg-surface">{children}</div>;
const CONTROLS: Controls = {
  controls: [
    { id: "state", label: "State", type: "choice", options: [{ value: "empty", label: "Empty" }, { value: "full", label: "Full" }], default: "empty" },
    { id: "dark", label: "Dark header", type: "toggle", value: "1", default: false },
    { id: "count", label: "Items", type: "range", min: 0, max: 10, step: 1, default: 3 },
    { id: "tags", label: "Tags", type: "multi", options: [{ value: "a", label: "New" }, { value: "b", label: "Sale" }], default: [] },
  ],
};
const LAYERS: LayerRow[] = [
  { id: "f1", kind: "frame", name: "Home", depth: 0, expandable: true, open: true, selected: false, own: true },
  { id: "t1", kind: "text", name: "Heading", depth: 1, selected: true, own: true },
  { id: "c1", kind: "component", name: "Button", depth: 1, selected: false, own: true },
  { id: "i1", kind: "image", name: "Cover", depth: 1, selected: false, hidden: true, own: true },
];
const SIZE_MODES = ["fixed", "fill", "hug"] as const;
const KINDS = ["feedback", "thought", "bug", "critical"];

/** Holds the open state a popover needs, starting open so there is something to see; the trigger is a real Button. */
function StagePopover({ children, confirm }: { children?: ReactNode; confirm?: { message: string; confirmLabel: string; tone: "positive" | "destructive" } }) {
  const [open, setOpen] = useState(true);
  const trigger = (
    <Button onClick={() => setOpen((now) => !now)}>{confirm ? "Delete" : "Menu"}</Button>
  );
  return (
    <div className="h-56 w-64">
      {confirm ? (
        <ConfirmPopover open={open} onClose={() => setOpen(false)} trigger={trigger} message={confirm.message} confirmLabel={confirm.confirmLabel} tone={confirm.tone} onConfirm={() => setOpen(false)} />
      ) : (
        <MotionPopover open={open} onClose={() => setOpen(false)} trigger={trigger} align="start" className="w-48 p-1">
          {children}
        </MotionPopover>
      )}
    </div>
  );
}

/**
 * The real components, as the canvas places them. Each is the file in `components/ui` itself, with its own props: change the file and the canvas shows it.
 * Only what can't come in an address is made here: an icon is named (`"icon": "plus"`), a toggle remembers its own choice.
 */
export const STAGE: StageEntry[] = [
  {
    id: "button",
    props: { variant: "secondary", children: "Button", icon: "", disabled: false, loading: false },
    options: { icon: ICON_NAMES },
    render: ({ icon: named, children, ...rest }) => (
      <Button {...(rest as Parameters<typeof Button>[0])} icon={icon(named)}>
        {String(children ?? "Button")}
      </Button>
    ),
  },
  {
    id: "icon-button",
    props: { variant: "secondary", size: "md", label: "Add", icon: "plus", disabled: false },
    options: { icon: ICON_NAMES.slice(1) },
    render: ({ icon: named, ...rest }) => <IconButton {...(rest as Omit<Parameters<typeof IconButton>[0], "children">)}>{icon(named) ?? <PlusIcon />}</IconButton>,
  },
  {
    id: "chip",
    props: { tone: "match", children: "Approved", hollow: false },
    render: ({ tone, children, hollow }) => (
      <Chip tone={tone as Tone} hollow={!!hollow}>
        {String(children ?? "")}
      </Chip>
    ),
  },
  { id: "dot", props: { tone: "match", hollow: false }, render: ({ tone, hollow }) => <Dot tone={tone as Tone} hollow={!!hollow} /> },
  {
    id: "toggle",
    props: { value: "design", label: "View", options: [{ id: "design", label: "Design", showLabel: true }, { id: "dev", label: "Dev", showLabel: true }] },
    render: ({ value, options, label }) => <StageToggle value={String(value)} options={options as { id: string; label: string }[]} label={String(label)} />,
  },
  {
    // The card of a dialog (what `DialogForm` puts in a modal), as the Rename dialog has it: its words, a field, and the buttons. The modal's overlay, scrim and focus trap are the
    // modal's, not the card's, so it sits on the canvas as it is. `fields` is how many text fields are in it; `busy` is the button working; `problem` is what it says is wrong.
    id: "dialog",
    props: { title: "Rename", description: "Only the name changes. Its address and its versions stay as they are.", submitLabel: "Rename", fields: 1, destructive: false, disabled: false, busy: false, problem: "" },
    render: ({ title, description, submitLabel, fields, destructive, disabled, busy, problem }) => {
      const count = Math.max(0, Math.min(3, Number(fields) || 0));
      return (
        // A form is as wide as a dialog is on a window; with no fields it hugs its words.
        <div style={{ width: count ? 512 : undefined }}>
          <ModalPanel label={String(title)} className={dialogClass(count > 0)}>
            <DialogCard
              title={String(title)}
              description={description ? String(description) : undefined}
              submitLabel={String(submitLabel)}
              busy={!!busy}
              problem={problem ? String(problem) : null}
              disabled={!!disabled}
              destructive={!!destructive}
              onSubmit={(event) => event.preventDefault()}
              onClose={() => undefined}
            >
              {count ? Array.from({ length: count }, (_, at) => <input key={at} aria-label={`Field ${at + 1}`} placeholder={`Field ${at + 1}`} className={fieldClass} />) : null}
            </DialogCard>
          </ModalPanel>
        </div>
      );
    },
  },
  {
    id: "step-dialog",
    props: { step: 0, tall: false, state: "working", title: "Where is it from?", subtitle: "Pick one to go on." },
    options: { state: ["working", "done", "failed"] },
    render: ({ step, tall, state, title, subtitle }) => {
      const at = Number(step) || 0;
      return (
        <div style={{ width: 512 }}>
          <ModalPanel label={String(title)} className={stepsPanelClass(at, tall ? [at] : [], [], false)}>
            {at === 0 ? (
              <ModalStep title={String(title)} subtitle={String(subtitle)} footer={<Button variant="primary">Continue</Button>}>
                <ChoiceCards options={[{ label: "Blank", about: "Start empty", icon: <PlusIcon />, onClick: () => undefined }, { label: "Template", about: "Start from one", icon: <PencilIcon />, onClick: () => undefined }]} />
              </ModalStep>
            ) : (
              <StatusStep icon={<CheckIcon />} state={state as "working" | "done" | "failed"} title={String(title)} subtitle={String(subtitle)} problem={state === "failed" ? "Something went wrong." : null} />
            )}
          </ModalPanel>
        </div>
      );
    },
  },
  { id: "stamp", props: { iso: "2026-11-20T09:30:00Z", relative: true }, render: ({ iso, relative }) => <Stamp iso={String(iso)} relative={!!relative} /> },
  { id: "linked-text", props: { text: "See https://every.to for more" }, render: ({ text }) => <LinkedText text={String(text)} /> },
  {
    id: "choice-cards",
    props: { count: 2, chosen: 0 },
    render: ({ count, chosen }) => (
      <div style={{ width: 360 }}>
        <ChoiceCards
          options={Array.from({ length: Math.max(1, Math.min(4, Number(count) || 2)) }, (_, at) => ({ label: `Choice ${at + 1}`, about: "A line about it", icon: at % 2 ? <PencilIcon /> : <PlusIcon />, chosen: at === Number(chosen), onClick: () => undefined }))}
        />
      </div>
    ),
  },
  {
    id: "tip",
    props: { label: "Add a layer", side: "below", align: "center" },
    options: { side: ["below", "above", "right"], align: ["start", "center", "end"] },
    render: ({ label, side, align }) => (
      <div className="py-10">
        <Tip label={String(label)} side={side as "below" | "above" | "right"} align={align as "start" | "center" | "end"}>
          <IconButton label="Add" variant="secondary" size="md">
            <PlusIcon />
          </IconButton>
        </Tip>
      </div>
    ),
  },
  {
    id: "toast",
    props: { text: "Saved", error: false, action: "Undo" },
    // Fixed to the window, so it is held in a box of its own: a transform makes the box what it is fixed to.
    render: ({ text, error, action }) => (
      <div style={{ transform: "translateZ(0)", width: 360, height: 96 }} className="relative">
        <Toast state="in" onDone={() => undefined} onClose={() => undefined} error={!!error} action={action ? { label: String(action), onPress: () => undefined } : undefined}>
          {String(text)}
        </Toast>
      </div>
    ),
  },
  {
    id: "confirm",
    props: { message: "Delete this version?", confirmLabel: "Delete", tone: "destructive" },
    options: { tone: ["positive", "destructive"] },
    render: ({ message, confirmLabel, tone }) => <StagePopover confirm={{ message: String(message), confirmLabel: String(confirmLabel), tone: tone as "positive" | "destructive" }} />,
  },
  {
    id: "menu",
    props: { items: 3 },
    render: ({ items }) => (
      <StagePopover>
        {Array.from({ length: Math.max(1, Math.min(8, Number(items) || 3)) }, (_, at) => (
          <button key={at} type="button" className={`${menuItem} text-foreground`}>
            Item {at + 1}
          </button>
        ))}
      </StagePopover>
    ),
  },
  {
    id: "user-avatar",
    props: { name: "Luke", size: 32 },
    render: ({ name, size }) => (
      <div style={{ width: Number(size) || 32, height: Number(size) || 32 }}>
        <UserAvatar name={String(name)} className="size-full" />
      </div>
    ),
  },
  {
    id: "avatar-stack",
    props: { names: "Luke, Ana, Sam" },
    render: ({ names }) => (
      <AvatarStack
        people={String(names).split(",").map((one) => one.trim()).filter(Boolean).map((name) => ({ login: name.toLowerCase(), name }))}
        className=""
        ring="ring-background"
      />
    ),
  },
  { id: "theme-row", props: {}, render: () => <div className="w-64"><ThemeRow /></div> },
  { id: "panel-title", props: { name: "Frame", note: "", component: false, fork: false }, render: ({ name, note, component, fork }) => <PanelFrame><PanelTitle name={String(name)} note={note ? String(note) : undefined} component={!!component} fork={!!fork} /></PanelFrame> },
  {
    id: "panel-section",
    props: { title: "Layout", applied: true },
    render: ({ title, applied }) => (
      <PanelFrame>
        <Section title={String(title)} applied={!!applied} onAdd={() => undefined} action={<PanelButton label="Add" onClick={() => undefined}><PlusIcon className="size-4" /></PanelButton>}>
          <div className="px-4">
            <Row>
              <NumberField glyph={<Glyph>W</Glyph>} label="Width" value="320" onCommit={() => undefined} />
              <NumberField glyph={<Glyph>H</Glyph>} label="Height" value="480" onCommit={() => undefined} />
            </Row>
          </div>
        </Section>
      </PanelFrame>
    ),
  },
  {
    id: "number-field",
    props: { label: "Width", value: "320", unit: "px", caption: "", mixed: false },
    options: { unit: ["px", "opacity", "number"] },
    render: ({ label, value, unit, caption, mixed }) => (
      <Hold start={String(value)} key={String(value)}>
        {(now, set) => (
          <div className="w-40">
            <NumberField glyph={<Glyph>W</Glyph>} label={String(label)} value={now} onCommit={set} unit={unit as "px" | "opacity" | "number"} caption={caption ? String(caption) : undefined} mixed={!!mixed} />
          </div>
        )}
      </Hold>
    ),
  },
  {
    id: "size-field",
    props: { label: "Width", mode: "fixed", value: "320" },
    options: { mode: [...SIZE_MODES] },
    render: ({ label, mode, value }) => (
      <Hold start={String(mode) as (typeof SIZE_MODES)[number]} key={String(mode)}>
        {(now, set) => (
          <div className="w-40">
            <SizeField glyph={<Glyph>W</Glyph>} label={String(label)} mode={now} value={String(value)} onCommit={() => undefined} onMode={set} />
          </div>
        )}
      </Hold>
    ),
  },
  {
    id: "select-field",
    props: { caption: "Weight", value: "regular" },
    options: { value: ["regular", "medium", "bold"] },
    render: ({ caption, value }) => (
      <Hold start={String(value)} key={String(value)}>
        {(now, set) => (
          <div className="w-40">
            <SelectField caption={caption ? String(caption) : undefined} label="Weight" value={now} options={["regular", "medium", "bold"].map((one) => ({ value: one, label: one }))} onChange={set} />
          </div>
        )}
      </Hold>
    ),
  },
  {
    id: "choice",
    props: { caption: "Direction", value: "row" },
    options: { value: ["row", "column"] },
    render: ({ caption, value }) => (
      <Hold start={String(value)} key={String(value)}>
        {(now, set) => (
          <div className="w-40">
            <Choice caption={caption ? String(caption) : undefined} label="Direction" value={now} onChange={set} options={[{ value: "row", title: "Row", icon: <ArrowIcon /> }, { value: "column", title: "Column", icon: <ArrowIcon className="rotate-90" /> }]} />
          </div>
        )}
      </Hold>
    ),
  },
  {
    id: "color-field",
    props: { caption: "Fill", value: "#3b82f6" },
    render: ({ caption, value }) => (
      <Hold start={String(value)} key={String(value)}>
        {(now, set) => (
          <div className="w-40">
            <ColorField label="Fill" caption={caption ? String(caption) : undefined} value={now} onCommit={set} />
          </div>
        )}
      </Hold>
    ),
  },
  {
    id: "check",
    props: { label: "Clip content", checked: true },
    render: ({ label, checked }) => (
      <Hold start={!!checked} key={String(checked)}>
        {(now, set) => <Check label={String(label)} checked={now} onChange={set} />}
      </Hold>
    ),
  },
  { id: "panel-button", props: { label: "Add" }, render: ({ label }) => <PanelButton label={String(label)} onClick={() => undefined}><PlusIcon className="size-4" /></PanelButton> },
  { id: "align-grid", props: { column: false }, render: ({ column }) => <Hold start={{ justify: "flex-start", align: "flex-start" }}>{(now, set) => <AlignGrid column={!!column} justify={now.justify} align={now.align} onChange={(justify, align) => set({ justify, align })} />}</Hold> },
  { id: "panel-empty", props: { text: "Select a layer to see its properties" }, render: ({ text }) => <PanelFrame><PanelEmpty icon={<PencilIcon />}>{String(text)}</PanelEmpty></PanelFrame> },
  {
    id: "comment-pin",
    props: { n: 3, name: "Luke", selected: false },
    render: ({ n, name, selected }) => (
      <div className="relative h-14 w-16">
        <Pin comment={sample({ n: Number(n) || 1, author: { login: "x", name: String(name) } })} left={16} top={48} selected={!!selected} onClick={() => undefined} />
      </div>
    ),
  },
  { id: "composer", props: { placeholder: "Add a comment", withKind: true }, render: ({ placeholder, withKind }) => <div className="w-72"><Composer onPost={() => undefined} onCancel={() => undefined} placeholder={String(placeholder)} withKind={!!withKind} /></div> },
  { id: "kind-chip", props: { kind: "bug" }, options: { kind: KINDS }, render: ({ kind }) => <KindChip kind={kind as CommentKind} /> },
  { id: "kind-picker", props: { value: "feedback" }, options: { value: KINDS }, render: ({ value }) => <Hold start={String(value) as CommentKind} key={String(value)}>{(now, set) => <KindPicker value={now} onChange={set} />}</Hold> },
  { id: "like-button", props: { likes: 2 }, render: ({ likes }) => <LikeButton comment={sample({ likes: Array.from({ length: Math.max(0, Number(likes) || 0) }, (_, at) => `Person ${at + 1}`) })} onLike={() => undefined} /> },
  { id: "resolve-toggle", props: { resolved: false, ghost: false }, render: ({ resolved, ghost }) => <ResolveToggle resolved={!!resolved} ghost={!!ghost} onToggle={() => undefined} /> },
  {
    id: "replies",
    props: { count: 2 },
    render: ({ count }) => (
      <div className="w-72">
        <Replies
          replies={Array.from({ length: Math.max(0, Math.min(4, Number(count) || 0)) }, (_, at) => sample({ id: `r${at}`, n: at + 4, parentId: "sample", text: `Reply ${at + 1}` }))}
          onReply={async () => true}
          onUndo={() => undefined}
        />
      </div>
    ),
  },
  {
    id: "comment-card",
    props: { text: "Could the button sit closer to the heading?", resolved: false },
    floating: true,
    // It is drawn on the window at its pin, so here the pin is the middle of the window.
    render: ({ text, resolved }) => (
      <CommentCard
        comment={sample({ text: String(text), resolvedAt: resolved ? "2026-11-21T09:30:00Z" : undefined })}
        replies={[sample({ id: "r1", n: 4, parentId: "sample", author: { login: "ana", name: "Ana" }, text: "Agreed." })]}
        at={{ left: typeof window === "undefined" ? 0 : window.innerWidth / 2, top: typeof window === "undefined" ? 0 : window.innerHeight / 2 }}
        onClose={() => undefined}
        onReply={async () => true}
        onResolve={() => undefined}
        onLike={() => undefined}
        onDelete={() => undefined}
        onCopy={() => undefined}
        onUndo={() => undefined}
      />
    ),
  },
  {
    id: "token-field",
    props: { label: "Fill", selected: "surface" },
    options: { selected: ["background", "surface", "accent", ""] },
    render: ({ label, selected }) => (
      <Hold start={String(selected) || null} key={String(selected)}>
        {(now, set) => (
          <div className="w-40">
            <TokenField glyph={<Glyph>F</Glyph>} label={String(label)} options={TOKENS} selected={now} onPick={(option) => set(option.key)} custom={(menu) => <div className="flex items-center gap-2"><span className="text-11 text-foreground-muted">Custom</span>{menu}</div>} />
          </div>
        )}
      </Hold>
    ),
  },
  {
    id: "colour-field",
    props: { label: "Fill", selected: "surface" },
    options: { selected: ["background", "surface", "accent", ""] },
    render: ({ label, selected }) => (
      <Hold start={String(selected) || null} key={String(selected)}>
        {(now, set) => (
          <div className="w-40">
            <ColourField label={String(label)} options={TOKENS} selected={now} value="#f7f7f5" onPick={(option) => set(option.key)} onCommit={() => undefined} />
          </div>
        )}
      </Hold>
    ),
  },
  { id: "preset-menu", props: { label: "Presets" }, render: ({ label }) => <PresetMenu label={String(label)} options={[0, 4, 8, 16]} onPick={() => undefined} /> },
  { id: "page-panel", props: {}, render: () => <Hold<CanvasPage | undefined> start={undefined}>{(page, set) => <PanelBox><PagePanel page={page} onChange={set} /></PanelBox>}</Hold> },
  {
    id: "notes-panel",
    props: { count: 2 },
    render: ({ count }) => (
      <Hold<string | null> start={null}>
        {(chosen, set) => (
          <PanelBox>
            <NotesPanel notes={Array.from({ length: Math.max(0, Math.min(6, Number(count) || 0)) }, (_, at) => sample({ id: `n${at}`, n: at + 1, note: true, text: `A note for the developers, number ${at + 1}.` }))} selectedId={chosen} onSelect={set} onDelete={() => undefined} />
          </PanelBox>
        )}
      </Hold>
    ),
  },
  { id: "layers-panel", props: {}, render: () => <Hold start={createHoverStore()}>{(hover) => <PanelBox><LayersPanel rows={LAYERS} hover={hover} onRename={() => undefined} onHover={() => undefined} onToggle={() => undefined} onMove={() => undefined} onSelect={() => undefined} onFold={() => undefined} /></PanelBox>}</Hold> },
  { id: "controls-panel", props: {}, render: () => <Hold<Record<string, string>> start={{ state: "empty", count: "3" }}>{(values, set) => <PanelBox><ControlsPanel controls={CONTROLS} values={values} onChange={(id, value) => set({ ...values, [id]: value })} /></PanelBox>}</Hold> },
  {
    id: "comments-panel",
    props: { count: 3 },
    render: ({ count }) => {
      const comments = Array.from({ length: Math.max(0, Math.min(6, Number(count) || 0)) }, (_, at) => sample({ id: `c${at}`, n: at + 1, text: `Comment ${at + 1}: could this be tighter?` }));
      return (
        <PanelBox>
          <CommentsPanel groups={[{ key: "v1", version: "v1.0", comments }]} currentKey="v1" replies={{}} selectedId={null} error={null} onSelect={() => undefined} onResolve={() => undefined} onDelete={() => undefined} onCopy={() => undefined} />
        </PanelBox>
      );
    },
  },
  { id: "unread-badge", props: { count: 3 }, render: ({ count }) => <UnreadBadge count={Number(count) || 0} /> },
  { id: "logo", props: {}, render: () => <Logo /> },
  {
    id: "view-menu",
    props: { zoom: 1, fit: false },
    render: ({ zoom, fit }) => (
      <Hold start={{ device: DEVICES[1], inApp: IN_APPS[0] }}>
        {(now, set) => (
          <div className="h-72 w-64">
            <ViewMenu device={now.device} zoom={Number(zoom) || 1} fit={!!fit} fitted={null} inApp={now.inApp} onInApp={(inApp) => set({ ...now, inApp })} onDevice={(device) => set({ ...now, device })} onZoom={() => undefined} onFit={() => undefined} />
          </div>
        )}
      </Hold>
    ),
  },
  { id: "bunch-panel", props: { count: 3 }, render: ({ count }) => <PanelBox><BunchPanel count={Number(count) || 2} onAlign={() => undefined} /></PanelBox> },
  {
    id: "multi-panel",
    props: {},
    render: () => {
      const targets: MultiTarget[] = [
        { x: 0, y: 0, width: 120, height: 80, radius: 8, opacity: 1, fill: "#3b82f6", strokeWidth: 0 },
        { x: 160, y: 0, width: 120, height: 80, radius: 8, opacity: 1, fill: "#10b981", strokeWidth: 0 },
      ];
      return <PanelBox><MultiPanel targets={targets} onAlign={() => undefined} onChange={() => undefined} /></PanelBox>;
    },
  },
  {
    id: "frame-panel",
    props: { name: "Card", width: 320, height: 200, radius: 12 },
    render: ({ name, width, height, radius }) => (
      <Hold<CanvasFrame> start={{ id: "f", name: String(name), x: 0, y: 0, width: Number(width) || 320, height: Number(height) || 200, radius: Number(radius) || 0 }} key={`${name}${width}${height}${radius}`}>
        {(frame, set) => (
          <div className="flex h-[36rem] w-72 flex-col overflow-y-auto border border-border bg-surface">
            <FramePanel frame={frame} unit={1} surface="#ffffff" onAutoLayout={() => undefined} onChange={(patch) => set({ ...frame, ...patch })} />
          </div>
        )}
      </Hold>
    ),
  },
  { id: "components-panel", props: {}, render: () => <PanelBox><ComponentsPanel open slug="design-system" /></PanelBox> },
  { id: "check-mark", props: { on: true, solid: false }, render: ({ on, solid }) => <CheckMark on={!!on} solid={!!solid} /> },
  ...STUDIO_STAGE,
];
