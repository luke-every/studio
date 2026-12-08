"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { canHover, MotionPopover } from "@/components/motion";
import { ControlsPanel, VariantPicker, VariantsDropdown } from "@/components/prototype/controls-panel";
import { usePrototypeControls } from "@/components/prototype/use-prototype-controls";
import { useVersionVariants } from "@/components/prototype/use-version-variants";
import { QA_PAGE_EVENT, readQaPage } from "@/components/prototype/qa-address";
import { VersionMenu } from "@/components/prototype/version-menu";
import { ViewMenu } from "@/components/prototype/view-menu";
import { ChevronDownIcon } from "@/components/shell/nav-icons";
import { barControl, IconButton } from "@/components/ui/button";
import { menuItem } from "@/components/ui/menu-item";
import { SIZING } from "@/components/ui/prototype-frame";
import { useStudioData } from "@/lib/data/studio-store";
import type { Device } from "@/lib/phone";
import { applyControls, defaultValues, keepValid, type ControlValues } from "@/lib/controls";
import { VARIANT_PARAM } from "@/lib/edits";
import { withParams } from "@/lib/flow";
import { useDevice, useFit, useZoom } from "@/lib/use-device";
import { listQaItems } from "@/lib/registry/actions";
import type { QaItem } from "@/lib/registry/design-qa";

/** A Design QA build on the left and any prototype's version on the right, framed at the same width. */
export function CompareView() {
  const { id } = useParams<{ id: string }>();
  const { prototypes } = useStudioData();
  const [item, setItem] = useState<QaItem | null | undefined>(undefined);
  // The view controls are the detail page's own, kept in the same place, and drawn the same on both sides.
  const [device, chooseDevice] = useDevice();
  const [zoom, chooseZoom] = useZoom();
  const [fit, chooseFit] = useFit();
  const [fitted, setFitted] = useState<number | null>(null);

  // The page this build was last opened on (the field in its Live list), so both pages show the same one.
  const go = useSyncExternalStore(
    (notify) => {
      window.addEventListener(QA_PAGE_EVENT, notify);
      window.addEventListener("storage", notify);
      return () => (window.removeEventListener(QA_PAGE_EVENT, notify), window.removeEventListener("storage", notify));
    },
    () => readQaPage(`qa-${id}`),
    () => "",
  );

  const load = useCallback(async () => {
    const result = await listQaItems();
    if (result.ok) setItem(result.value.find((one) => one.id === id) ?? null);
  }, [id]);
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    window.addEventListener("focus", load);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  // The prototypes to compare against: not the QA builds themselves, most recently changed first.
  const choices = prototypes.filter((one) => !one.archived && !one.slug.startsWith("qa-")).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const [picked, setPicked] = useState<{ slug: string; version: string } | null>(null);
  const prototype = choices.find((one) => one.slug === picked?.slug) ?? choices[0];
  const versions = (prototype?.versions ?? []).filter((one) => !one.blank && (one.live ? one.liveUrl : one.url));
  const version = versions.find((one) => one.version === (picked?.slug === prototype?.slug ? picked.version : prototype?.current.version)) ?? versions[0];
  const base = version ? (version.live ? version.liveUrl : version.url) ?? null : null;

  // What the prototype offers to adjust, as on its own page: the choices belong to the version on screen.
  const offered = usePrototypeControls(base ?? undefined, version?.live && prototype ? { slug: prototype.slug } : undefined);
  const [chosen, setChosen] = useState<{ id: string; values: ControlValues; variant: string | null }>({ id: "", values: {}, variant: null });
  const mine = keepValid(offered, chosen.id === version?.id ? chosen.values : {});
  const values = { ...defaultValues(offered), ...mine };
  const variants = useVersionVariants(version && !version.live ? version.url : undefined);
  const variant = variants.find((one) => one.id === (chosen.id === version?.id ? chosen.variant : null))?.id ?? null;
  const change = (next: { values?: ControlValues; variant?: string | null }) => version && setChosen({ id: version.id, values: next.values ?? mine, variant: next.variant === undefined ? variant : next.variant });
  const right = base ? withParams(applyControls(base, offered, values), variant ? { [VARIANT_PARAM]: variant } : {}) : null;
  const options =
    offered || variants.length ? (
      <>
        {variants.length ? <VariantPicker variants={variants} value={variant} onChange={(next) => change({ variant: next })} /> : null}
        {offered ? <ControlsPanel controls={offered} values={values} onChange={(id, value) => change({ values: { ...mine, [id]: value } })} /> : null}
      </>
    ) : null;

  const view = { device, zoom, fit, onFit: setFitted };

  return (
    <div className="flex min-h-[32rem] flex-col px-5 pb-4 pt-4 sm:px-4 lg:h-dvh">
      <div className="relative flex min-h-0 flex-1 flex-col rounded-[var(--r-tile)] bg-tile">
        <div className="relative z-10 grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 p-3">
          <span className="justify-self-start">
            <IconButton href="/design-qa" tooltipAlign="start">Close compare</IconButton>
          </span>
          <ViewMenu device={device} zoom={zoom} fit={fit} fitted={fitted} onDevice={chooseDevice} onZoom={chooseZoom} onFit={chooseFit} />
          <span />
        </div>

        {item === undefined ? (
          <p className="pulse-soft px-5 text-12 text-foreground-muted">Loading</p>
        ) : item === null ? (
          <p className="px-5 text-12 text-foreground-muted">That build isn&apos;t here any more. Choose one from Design QA.</p>
        ) : item.state !== "running" ? (
          <p className="px-5 text-12 text-foreground-muted">
            This build isn&apos;t running. <Link href="/design-qa" className="text-foreground underline">Start it in Design QA</Link>, then come back.
          </p>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 px-3 pb-3 lg:grid-cols-2">
            <Pane
              {...view}
              report
              src={`http://localhost:${item.framePort}${go || "/"}`}
              title={item.branch}
              header={<span className={`${barControl} truncate text-12 font-medium`}>Build · {item.branch}</span>}
            />
            <Pane
              {...view}
              src={right}
              title={prototype ? `${prototype.name} ${version?.version ?? ""}` : "Prototype"}
              header={
                prototype ? (
                  <span className="flex min-w-0 items-center gap-2">
                    <PrototypeMenu choices={choices.map((one) => ({ slug: one.slug, name: one.name }))} value={prototype.slug} onSelect={(slug) => setPicked({ slug, version: choices.find((one) => one.slug === slug)?.current.version ?? "" })} />
                    {version ? <VersionMenu slug={prototype.slug} versions={versions} selectedId={version.id} onSelect={(next) => setPicked({ slug: prototype.slug, version: next.version })} /> : null}
                    {options ? <VariantsDropdown label="Options" above={false}>{options}</VariantsDropdown> : null}
                  </span>
                ) : (
                  <span className={`${barControl} text-12 text-foreground-muted`}>No prototypes yet</span>
                )
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** The prototype to compare against: a button that opens the list, as the version's does. */
function PrototypeMenu({ choices, value, onSelect }: { choices: { slug: string; name: string }[]; value: string; onSelect: (slug: string) => void }) {
  const [open, setOpen] = useState(false);
  const current = choices.find((one) => one.slug === value);
  return (
    <MotionPopover
      open={open}
      onClose={() => setOpen(false)}
      onOpen={() => setOpen(true)}
      align="start"
      className="w-64"
      trigger={
        <IconButton onClick={() => setOpen((now) => canHover() || !now)} aria-haspopup="listbox" aria-expanded={open}>
          <span className="max-w-[12rem] truncate">{current?.name}</span>
          <ChevronDownIcon className="size-3.5 text-foreground-subtle" />
        </IconButton>
      }
    >
      <ul role="listbox" aria-label="Prototypes" className="flex max-h-96 flex-col overflow-y-auto">
        {choices.map((one) => (
          <li key={one.slug}>
            <button type="button" role="option" aria-selected={one.slug === value} onClick={() => (onSelect(one.slug), setOpen(false))} className={`${menuItem} text-foreground ${one.slug === value ? "bg-menu-hover" : ""}`}>
              {one.name}
            </button>
          </li>
        ))}
      </ul>
    </MotionPopover>
  );
}

/** Room left round the frame, top and bottom, as on the detail page. */
const BREATH = 24;

/**
 * One side: its chip, then the page in a device-shaped frame clipped to the device's corners. The page is laid out at
 * the device's own size and scaled, to fit the room or to the chosen zoom, so both sides always show the same thing.
 */
function Pane({ header, src, title, device, zoom, fit, report, onFit }: { header: ReactNode; src: string | null; title: string; device: Device; zoom: number; fit: boolean; /** This side says what size fitting works out to. */ report?: boolean; onFit: (scale: number | null) => void }) {
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const measure = () => setRoom({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  const fitScale = room ? Math.max(0.1, Math.min(room.width / device.width, (room.height - BREATH * 2) / device.height)) : null;
  const scale = fit ? (fitScale ?? 1) : zoom;
  useEffect(() => {
    if (report) onFit(fit ? fitScale : null);
  }, [report, fit, fitScale, onFit]);

  return (
    <section className="flex min-h-[28rem] min-w-0 flex-col lg:min-h-0">
      <div className="flex shrink-0 items-center justify-center pb-3">{header}</div>
      <div ref={stage} className="flex min-h-0 flex-1 overflow-auto py-6 [scrollbar-width:thin]">
        <div
          style={{ width: device.width * scale, height: device.height * scale }}
          className={`${SIZING} relative isolate m-auto shrink-0 overflow-clip bg-surface [transform:translateZ(0)] ${device.kind === "phone" ? "rounded-[var(--r-device)]" : "rounded-[var(--r-lg)]"}`}
        >
          {src ? (
            <iframe
              key={src}
              src={src}
              title={title}
              className={`${SIZING} absolute left-0 top-0 block border-0 bg-white`}
              style={{ width: device.width, height: device.height, transform: `scale(${scale})`, transformOrigin: "0 0" }}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}
