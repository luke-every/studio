"use client";

import { useState, type ReactNode } from "react";

import { ArrowIcon, CheckIcon, CloseIcon, EyeIcon, PencilIcon, PlusIcon, SearchIcon, TrashIcon } from "@/components/shell/nav-icons";
import { Button, IconButton } from "@/components/ui/button";
import { CheckMark } from "@/components/ui/check-mark";
import { Chip, Dot, type Tone } from "@/components/ui/chip";
import { Toggle } from "@/components/ui/toggle";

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
const icon = (name: unknown) => (typeof name === "string" ? ICONS[name] : undefined);

type Props = Record<string, unknown>;
export type StageEntry = {
  /** Matches `STUDIO_COMPONENTS` (`lib/design-system/components.ts`). */
  id: string;
  /** What it starts with: the baseline, so it is something as soon as it is placed. The canvas lays its own props over these. */
  props: Props;
  render: (props: Props) => ReactNode;
};

/** A toggle keeps its own choice, as it does where it is used; the stage only says which it begins on. */
function StageToggle({ value, options, label }: { value?: string; options: { id: string; label: string }[]; label: string }) {
  const [chosen, setChosen] = useState(value ?? options[0]?.id ?? "");
  return <Toggle value={chosen} onChange={setChosen} options={options} label={label} />;
}

/**
 * The real components, as the canvas places them. Each is the file in `components/ui` itself, with its own props: change the file and the canvas shows it.
 * Only what can't come in an address is made here: an icon is named (`"icon": "plus"`), a toggle remembers its own choice.
 */
export const STAGE: StageEntry[] = [
  {
    id: "button",
    props: { variant: "secondary", children: "Button" },
    render: ({ icon: named, children, ...rest }) => (
      <Button {...(rest as Parameters<typeof Button>[0])} icon={icon(named)}>
        {String(children ?? "Button")}
      </Button>
    ),
  },
  {
    id: "icon-button",
    props: { variant: "secondary", size: "md", label: "Add", icon: "plus" },
    render: ({ icon: named, ...rest }) => <IconButton {...(rest as Omit<Parameters<typeof IconButton>[0], "children">)}>{icon(named) ?? <PlusIcon />}</IconButton>,
  },
  {
    id: "chip",
    props: { tone: "match", children: "Approved" },
    render: ({ tone, children, hollow }) => (
      <Chip tone={tone as Tone} hollow={!!hollow}>
        {String(children ?? "")}
      </Chip>
    ),
  },
  { id: "dot", props: { tone: "match" }, render: ({ tone, hollow }) => <Dot tone={tone as Tone} hollow={!!hollow} /> },
  {
    id: "toggle",
    props: { value: "design", label: "View", options: [{ id: "design", label: "Design", showLabel: true }, { id: "dev", label: "Dev", showLabel: true }] },
    render: ({ value, options, label }) => <StageToggle value={String(value)} options={options as { id: string; label: string }[]} label={String(label)} />,
  },
  { id: "check-mark", props: { on: true }, render: ({ on, solid }) => <CheckMark on={!!on} solid={!!solid} /> },
];
