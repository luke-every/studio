"use client";

import { useState, type ReactNode } from "react";

import { canHover, MotionPopover } from "@/components/motion";
import { ChevronDownIcon, DesktopIcon, FitIcon, LargePhoneIcon, MinusIcon, PlusIcon, SmallPhoneIcon, TabletIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { DEVICES, IN_APPS, ZOOMS, type Device, type InApp } from "@/lib/phone";

const percent = (zoom: number) => `${Math.round(zoom * 100)}%`;

/** The picture for each device, by its id: here, and on the canvas's switches. */
export const deviceIcons: Record<string, (props: { className?: string }) => ReactNode> = {
  "iphone-se": SmallPhoneIcon,
  "iphone-14": LargePhoneIcon,
  tablet: TabletIcon,
  desktop: DesktopIcon,
};

const step = "grid size-8 place-items-center rounded-[var(--r-full)] text-foreground transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-hover disabled:opacity-30 disabled:hover:bg-transparent";

/**
 * How the prototype is previewed, in one place: how big it is drawn (a step
 * down or up, or fitted to the room) and which device it is laid out for.
 */
export function ViewMenu({
  device,
  zoom,
  fit,
  fitted,
  inApp,
  onInApp,
  onDevice,
  onZoom,
  onFit,
  compact = false,
  icon = false,
}: {
  device: Device;
  zoom: number;
  fit: boolean;
  /** While scaled to fit: the size that works out to. */
  fitted: number | null;
  /** Left out where there are no bars to draw (the compare page): the "Opened in" choice goes with them. */
  inApp?: InApp;
  onInApp?: (app: InApp) => void;
  onDevice: (device: Device) => void;
  onZoom: (zoom: number) => void;
  onFit: (fit: boolean) => void;
  /** Just the word View on the button: where the room beside the prototype is narrow. */
  compact?: boolean;
  /** Only the device's picture on the button, and the menu opens from the right edge: where the choice is rarely changed. */
  icon?: boolean;
}) {
  const [open, setOpen] = useState(false);

  const now = fit && fitted ? fitted : zoom;

  return (
    <MotionPopover
      open={open}
      onClose={() => setOpen(false)}
      onOpen={() => setOpen(true)}
      align={icon ? "end" : "center"}
      className="w-72"
      trigger={
        <IconButton label={icon ? "View" : undefined} tooltipAlign={icon ? "end" : undefined} onClick={() => setOpen((value) => canHover() || !value)} aria-haspopup="menu" aria-expanded={open}>
          {icon ? (
            (() => {
              const Icon = deviceIcons[device.id] ?? DesktopIcon;
              return <Icon />;
            })()
          ) : (
          <span>
            {compact ? (
              "View"
            ) : (
              <>
                {/* A component is drawn at the size it has, not on a device: its size is what to say. */}
                {device.id === "stage" ? `${Math.round(device.width)} × ${Math.round(device.height)}` : device.name}
                {device.kind === "phone" && inApp && inApp.id !== "none" ? ` · ${inApp.name}` : ""} · {percent(now)}
              </>
            )}
          </span>
          )}
          {icon ? null : <ChevronDownIcon className="size-3.5 text-foreground-subtle" />}
        </IconButton>
      }
    >
      <ViewControls device={device} zoom={zoom} fit={fit} fitted={fitted} inApp={inApp} onInApp={onInApp} onDevice={onDevice} onZoom={onZoom} onFit={onFit} onDone={() => setOpen(false)} />
    </MotionPopover>
  );
}

/** How the prototype is previewed, as the body of a menu: the size (a step down or up, or fitted to the room), the device, and what a phone is opened in. `onDone` is called when a choice should close the menu. */
export function ViewControls({
  device,
  zoom,
  fit,
  fitted,
  inApp,
  onInApp,
  onDevice,
  onZoom,
  onFit,
  onDone,
  sizing = true,
}: {
  device: Device;
  zoom: number;
  fit: boolean;
  fitted: number | null;
  inApp?: InApp;
  onInApp?: (app: InApp) => void;
  onDevice: (device: Device) => void;
  onZoom: (zoom: number) => void;
  onFit: (fit: boolean) => void;
  onDone: () => void;
  /** The size (a step down or up, and Fit): left out where only the device and what a phone is opened in are of interest. */
  sizing?: boolean;
}) {
  // What is on screen now, whether chosen or fitted; a step goes from there to the next size in that direction.
  const now = fit && fitted ? fitted : zoom;
  const smaller = [...ZOOMS].reverse().find((size) => size < now - 0.005);
  const larger = ZOOMS.find((size) => size > now + 0.005);
  const go = (size: number | undefined) => {
    if (size === undefined) return;
    onZoom(size);
    onFit(false);
  };

  return (
      <div className="flex flex-col gap-3 p-1.5">
        {/* Size: a step down, the size, a step up, and fitting to the room. */}
        {sizing ? (
        <div className="flex items-center justify-between gap-2">
          <div role="group" aria-label="Zoom" className="inline-flex h-9 items-center rounded-[var(--r-control)] border border-border bg-surface p-0.5">
            <button type="button" aria-label="Zoom out" disabled={smaller === undefined} onClick={() => go(smaller)} className={step}>
              <MinusIcon />
            </button>
            <span aria-live="polite" className="min-w-12 text-center text-12 font-medium tabular-nums text-foreground">
              {percent(now)}
            </span>
            <button type="button" aria-label="Zoom in" disabled={larger === undefined} onClick={() => go(larger)} className={step}>
              <PlusIcon />
            </button>
          </div>
          <button
            type="button"
            aria-pressed={fit}
            onClick={() => {
              onFit(true);
              onDone();
            }}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-[var(--r-control)] border px-4 text-12 font-medium transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${
              fit ? "border-transparent bg-accent text-accent-foreground" : "border-border bg-surface text-foreground hover:bg-[var(--control-hover)]"
            }`}
          >
            <FitIcon className="size-4" />
            Fit
          </button>
        </div>
        ) : null}

        {/* Device: a tile each, drawn to its proportions. */}
        <div role="radiogroup" aria-label="Device" className="grid grid-cols-4 gap-1.5">
          {DEVICES.map((option) => {
            const on = option.id === device.id;
            const Icon = deviceIcons[option.id];
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={on}
                title={`${option.width} × ${option.height}`}
                onClick={() => {
                  onDevice(option);
                  onDone();
                }}
                className={`flex flex-col items-center gap-1.5 rounded-[var(--r-lg)] px-1 py-2.5 text-center transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${
                  on ? "bg-surface-inset text-foreground ring-1 ring-border-strong" : "text-foreground-muted hover:bg-surface-hover hover:text-foreground"
                }`}
              >
                <Icon className="size-6" />
                <span className="text-11 font-medium leading-tight">{option.name}</span>
              </button>
            );
          })}
        </div>

        {/* In app: what a phone is opened inside, as from an ad. Only a phone has one. */}
        {device.kind === "phone" && inApp && onInApp ? (
          <div className="flex flex-col gap-1.5">
            <span className="px-1 text-11 text-foreground-muted">Opened in</span>
            <div role="radiogroup" aria-label="Opened in" className="grid grid-cols-3 gap-1.5">
              {IN_APPS.map((option) => {
                const on = option.id === inApp.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      onInApp(option);
                      onDone();
                    }}
                    className={`h-8 rounded-[var(--r-lg)] px-2 text-11 font-medium transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${
                      on ? "bg-surface-inset text-foreground ring-1 ring-border-strong" : "text-foreground-muted hover:bg-surface-hover hover:text-foreground"
                    }`}
                  >
                    {option.name}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
  );
}
