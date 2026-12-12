"use client";

import { useState } from "react";

import { EyeIcon, EyeOffIcon } from "@/components/shell/nav-icons";
import { TokenColourField } from "@/components/prototype/colour-picker";
import { Choice, Field, Glyph, NumberField, PanelButton, Row, SelectField, Section } from "@/components/prototype/edit-fields";
import type { FillLayer, Filters, FrameExtras, Shadow } from "@/lib/canvas-saved";
import { hasFilters, parseShadows } from "@/lib/css-look";

/** What the sections of the frame panel share: a length shown in pixels, a number typed, and a colour the way the field reads it. */
export const px = (n: number) => `${Math.round(n * 100) / 100}px`;
export const number = (css: string) => parseFloat(css) || 0;
/** The colour field reads colours as the browser reports them (`rgb(...)`), and a frame's fill is kept as it was typed (`#fff`), so it is put the same way. */
export const asRgb = (css: string) => {
  const hex = css.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
  if (!hex) return css;
  const full = hex.length === 3 ? hex.replace(/./g, "$&$&") : hex;
  return `rgb(${parseInt(full.slice(0, 2), 16)}, ${parseInt(full.slice(2, 4), 16)}, ${parseInt(full.slice(4, 6), 16)})`;
};

/** The extras with a change put in, and none at all when nothing is left in them. */
export function withExtras(extras: FrameExtras | undefined, patch: Partial<FrameExtras>): FrameExtras | undefined {
  const next: Record<string, unknown> = { ...extras, ...patch };
  for (const key of Object.keys(next)) {
    const value = next[key];
    if (value === undefined || (Array.isArray(value) && !value.length) || (key === "filter" || key === "backdrop" ? !hasFilters(value as Filters) : false)) delete next[key];
  }
  return Object.keys(next).length ? (next as FrameExtras) : undefined;
}

const control = "grid size-5 place-items-center rounded-[var(--r-xs)] text-foreground-muted transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:text-foreground";

// ---- Gradient fills

type Gradient = Extract<FillLayer, { kind: "gradient" }>;

/** The stops, the angle and the centre of a gradient fill. */
export function GradientEditor({ layer, onChange }: { layer: Gradient; onChange: (next: Gradient) => void }) {
  const stop = (at: number, patch: Partial<Gradient["stops"][number]>) => onChange({ ...layer, stops: layer.stops.map((one, i) => (i === at ? { ...one, ...patch } : one)) });
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  return (
    <>
      {layer.shape !== "radial" ? (
        <NumberField unit="number" glyph={<Glyph><circle cx="8" cy="8" r="5.5" /><path d="M8 8l3-3" /></Glyph>} label="Angle" caption={layer.shape === "conic" ? "Start angle" : "Angle"} value={String(layer.angle)} onCommit={(css) => onChange({ ...layer, angle: number(css) })} />
      ) : null}
      {layer.shape !== "linear" ? (
        <Row>
          <NumberField unit="number" glyph={<span className="text-11">X</span>} label="Centre X" caption="Centre" value={String(layer.at?.x ?? 50)} onCommit={(css) => onChange({ ...layer, at: { x: number(css), y: layer.at?.y ?? 50 } })} />
          <NumberField unit="number" glyph={<span className="text-11">Y</span>} label="Centre Y" caption="&nbsp;" value={String(layer.at?.y ?? 50)} onCommit={(css) => onChange({ ...layer, at: { x: layer.at?.x ?? 50, y: number(css) } })} />
        </Row>
      ) : null}
      <Field caption="Stops">
        <div className="flex flex-col gap-2">
          {layer.stops.map((one, at) => (
            <div key={at} className="grid grid-cols-[minmax(0,1fr)_4.5rem_auto] items-center gap-2">
              <TokenColourField label={`Stop ${at + 1}`} value={asRgb(one.color)} onCommit={(css) => stop(at, { color: css })} />
              <NumberField unit="number" glyph={<span className="text-11">%</span>} label={`Stop ${at + 1} position`} value={String(Math.round(one.at))} onCommit={(css) => stop(at, { at: clamp(number(css)) })} />
              <button type="button" aria-label="Remove stop" disabled={layer.stops.length <= 2} onClick={() => onChange({ ...layer, stops: layer.stops.filter((_, i) => i !== at) })} className={`${control} disabled:opacity-40`}>
                −
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              // A new stop goes in the biggest gap, in the colour of the one before it.
              const sorted = [...layer.stops].sort((x, y) => x.at - y.at);
              let best = 0;
              let gap = -1;
              for (let i = 0; i < sorted.length - 1; i++) {
                if (sorted[i + 1].at - sorted[i].at > gap) {
                  gap = sorted[i + 1].at - sorted[i].at;
                  best = i;
                }
              }
              const middle = (sorted[best].at + sorted[best + 1].at) / 2;
              onChange({ ...layer, stops: [...layer.stops, { color: sorted[best].color, at: Math.round(middle) }].sort((a, b) => a.at - b.at) });
            }}
            className="h-6 rounded-[var(--r-control)] border border-border px-3 text-11 text-foreground transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset"
          >
            Add stop
          </button>
        </div>
      </Field>
    </>
  );
}

/** The two colours a new gradient begins with: the fill it replaces, to see-through. */
export function newGradient(shape: Gradient["shape"], from: string): Gradient {
  return { kind: "gradient", shape, angle: shape === "conic" ? 0 : 180, ...(shape === "linear" ? {} : { at: { x: 50, y: 50 } }), stops: [{ color: from, at: 0 }, { color: "rgba(0, 0, 0, 0)", at: 100 }] };
}

// ---- Effects

const DEFAULT_SHADOW = (unit: number): Shadow => ({ x: 0, y: 4 / unit, blur: 8 / unit, spread: 0, color: "rgba(0, 0, 0, 0.25)" });

/** The adjustments a filter has beside blur: what each is called and where it rests (100 is as it was, 0 none). */
const ADJUST: { key: keyof Filters; label: string; rest: number }[] = [
  { key: "brightness", label: "Brightness", rest: 100 },
  { key: "contrast", label: "Contrast", rest: 100 },
  { key: "saturate", label: "Saturation", rest: 100 },
  { key: "grayscale", label: "Grayscale", rest: 0 },
  { key: "sepia", label: "Sepia", rest: 0 },
  { key: "invert", label: "Invert", rest: 0 },
  { key: "hue", label: "Hue", rest: 0 },
];

const put = (filters: Filters | undefined, key: keyof Filters, value: number, rest: number): Filters | undefined => {
  const next = { ...filters };
  if (value === rest) delete next[key];
  else next[key] = value;
  return hasFilters(next) ? next : undefined;
};

/** Shadows (drop and inner, any number), blur of the layer and of what is behind it, and the adjustments of its colours. A plus until it has any. */
export function EffectsSection({ extras, unit, onExtras }: { extras?: FrameExtras; unit: number; onExtras: (patch: Partial<FrameExtras>) => void }) {
  const [more, setMore] = useState(false);
  const shadows = extras?.shadows ?? [];
  const applied = shadows.length > 0 || hasFilters(extras?.filter) || hasFilters(extras?.backdrop);
  const setShadow = (at: number, patch: Partial<Shadow>) => onExtras({ shadows: shadows.map((one, i) => (i === at ? { ...one, ...patch } : one)) });
  return (
    <Section
      title="Effects"
      spaced
      applied={applied}
      onAdd={() => onExtras({ shadows: [DEFAULT_SHADOW(unit), ...shadows] })}
      action={
        <PanelButton label="Add shadow" onClick={() => onExtras({ shadows: [DEFAULT_SHADOW(unit), ...shadows] })}>
          +
        </PanelButton>
      }
    >
      {shadows.map((one, at) => (
        <div key={at} className={`flex flex-col gap-2 rounded-[var(--r-md)] border border-border p-2 ${one.hidden ? "opacity-50" : ""}`}>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <SelectField
                label={`Shadow ${at + 1} type`}
                value={one.inset ? "inner" : "drop"}
                options={[
                  { value: "drop", label: "Drop shadow" },
                  { value: "inner", label: "Inner shadow" },
                ]}
                onChange={(kind) => setShadow(at, { inset: kind === "inner" ? true : undefined })}
              />
            </div>
            <button type="button" aria-label={one.hidden ? "Show shadow" : "Hide shadow"} onClick={() => setShadow(at, { hidden: one.hidden ? undefined : true })} className={control}>
              {one.hidden ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
            </button>
            <button type="button" aria-label="Remove shadow" onClick={() => onExtras({ shadows: shadows.filter((_, i) => i !== at) })} className={control}>
              −
            </button>
          </div>
          <Row>
            <NumberField glyph={<span className="text-11">X</span>} label="Shadow X" value={px(one.x * unit)} onCommit={(css) => setShadow(at, { x: number(css) / unit })} />
            <NumberField glyph={<span className="text-11">Y</span>} label="Shadow Y" value={px(one.y * unit)} onCommit={(css) => setShadow(at, { y: number(css) / unit })} />
          </Row>
          <Row>
            <NumberField glyph={<span className="text-11">B</span>} label="Shadow blur" caption="Blur" value={px(one.blur * unit)} onCommit={(css) => setShadow(at, { blur: Math.max(0, number(css)) / unit })} />
            <NumberField glyph={<span className="text-11">S</span>} label="Shadow spread" caption="Spread" value={px(one.spread * unit)} onCommit={(css) => setShadow(at, { spread: number(css) / unit })} />
          </Row>
          <TokenColourField label={`Shadow ${at + 1} colour`} value={asRgb(one.color)} onCommit={(css) => setShadow(at, { color: css })} />
        </div>
      ))}
      <Row>
        <NumberField glyph={<Glyph><circle cx="8" cy="8" r="5.5" strokeDasharray="1.5 2" /></Glyph>} label="Layer blur" caption="Layer blur" value={px((extras?.filter?.blur ?? 0) * unit)} onCommit={(css) => onExtras({ filter: put(extras?.filter, "blur", Math.max(0, number(css)) / unit, 0) })} />
        <NumberField glyph={<Glyph><rect x="2.5" y="2.5" width="11" height="11" rx="2" strokeDasharray="1.5 2" /></Glyph>} label="Background blur" caption="Background blur" value={px((extras?.backdrop?.blur ?? 0) * unit)} onCommit={(css) => onExtras({ backdrop: put(extras?.backdrop, "blur", Math.max(0, number(css)) / unit, 0) })} />
      </Row>
      <button type="button" aria-expanded={more} onClick={() => setMore((now) => !now)} className="h-6 self-start text-11 text-foreground-muted transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:text-foreground">
        {more ? "Fewer adjustments" : "More adjustments"}
      </button>
      {more ? (
        <div className="grid grid-cols-2 gap-2">
          {ADJUST.map(({ key, label, rest }) => (
            <NumberField key={key} unit="number" glyph={<span className="text-11">{key === "hue" ? "°" : "%"}</span>} label={label} caption={label} value={String(extras?.filter?.[key] ?? rest)} onCommit={(css) => onExtras({ filter: put(extras?.filter, key, number(css), rest) })} />
          ))}
          <NumberField unit="number" glyph={<span className="text-11">%</span>} label="Background saturation" caption="Background saturation" value={String(extras?.backdrop?.saturate ?? 100)} onCommit={(css) => onExtras({ backdrop: put(extras?.backdrop, "saturate", number(css), 100) })} />
        </div>
      ) : null}
    </Section>
  );
}

// ---- Corners, rotation and blending

const BLENDS = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"];
const nice = (name: string) => name.charAt(0).toUpperCase() + name.slice(1).replace(/-/g, " ");

/** Each corner on its own (top left, top right, bottom left, bottom right), in the order they are read on the page; stored as CSS orders them (clockwise). */
export function CornerFields({ corners, unit, onChange }: { corners: [number, number, number, number]; unit: number; onChange: (corners: [number, number, number, number]) => void }) {
  const set = (at: number, css: string) => onChange(corners.map((one, i) => (i === at ? Math.max(0, number(css)) / unit : one)) as [number, number, number, number]);
  const mark = (path: string) => <Glyph><path d={path} /></Glyph>;
  return (
    <div className="col-span-2 grid grid-cols-2 gap-2">
      <NumberField glyph={mark("M2.5 13.5V6a3.5 3.5 0 0 1 3.5-3.5h7.5")} label="Top left radius" value={px(corners[0] * unit)} onCommit={(css) => set(0, css)} />
      <NumberField glyph={mark("M13.5 13.5V6A3.5 3.5 0 0 0 10 2.5H2.5")} label="Top right radius" value={px(corners[1] * unit)} onCommit={(css) => set(1, css)} />
      <NumberField glyph={mark("M2.5 2.5V10A3.5 3.5 0 0 0 6 13.5h7.5")} label="Bottom left radius" value={px(corners[3] * unit)} onCommit={(css) => set(3, css)} />
      <NumberField glyph={mark("M13.5 2.5V10a3.5 3.5 0 0 1-3.5 3.5H2.5")} label="Bottom right radius" value={px(corners[2] * unit)} onCommit={(css) => set(2, css)} />
    </div>
  );
}

/** How a frame turns and blends: its rotation in degrees and how it mixes with what is under it. */
export function BlendRow({ extras, onExtras }: { extras?: FrameExtras; onExtras: (patch: Partial<FrameExtras>) => void }) {
  return (
    <Row>
      <NumberField unit="number" glyph={<Glyph><path d="M8 2.5a5.5 5.5 0 1 1-5.2 3.7M2.5 2.5v4h4" /></Glyph>} label="Rotation" caption="Rotation" value={String(extras?.rotation ?? 0)} onCommit={(css) => onExtras({ rotation: number(css) || undefined })} />
      <SelectField label="Blend mode" caption="Blend" value={extras?.blend ?? "normal"} options={BLENDS.map((name) => ({ value: name, label: nice(name) }))} onChange={(blend) => onExtras({ blend: blend === "normal" ? undefined : blend })} />
    </Row>
  );
}

// ---- Borders

export type Border = NonNullable<FrameExtras["border"]>;

/** The border of a frame as one thing, whichever of its fields keeps it: the plain stroke, or the border that is dashed or on some sides. */
export function StrokeSides({ border, unit, onChange }: { border: Border | undefined; unit: number; onChange: (border: Border | undefined) => void }) {
  const widths = border?.widths ?? [1 / unit, 1 / unit, 1 / unit, 1 / unit];
  const even = widths.every((one) => one === widths[0]);
  const [sides, setSides] = useState(!even);
  const current: Border = border ?? { widths: widths as Border["widths"], style: "solid", color: "#000000" };
  const setWidths = (next: number[]) => onChange(next.every((one) => one <= 0) ? undefined : { ...current, widths: next.map((one) => Math.max(0, one)) as Border["widths"] });
  return (
    <>
      <Row>
        <TokenColourField label="Stroke" caption="Colour" value={asRgb(border?.color ?? "#000000")} onCommit={(css) => onChange({ ...current, color: css })} />
        <NumberField
          glyph={<span className="text-11">W</span>}
          label="Stroke width"
          caption="Width"
          mixed={!even}
          value={px((border ? widths[0] : 0) * unit)}
          onCommit={(css) => setWidths([number(css) / unit, number(css) / unit, number(css) / unit, number(css) / unit])}
          trailing={
            <button type="button" aria-label="Sides" aria-pressed={sides} title="Sides" onClick={() => setSides((now) => !now)} className={`${control} ${sides ? "text-foreground" : ""}`}>
              <Glyph><rect x="2.5" y="2.5" width="11" height="11" rx="1" strokeDasharray="2.5 2" /></Glyph>
            </button>
          }
        />
      </Row>
      {sides ? (
        <div className="grid grid-cols-2 gap-2">
          {(["Top", "Right", "Bottom", "Left"] as const).map((side, at) => (
            <NumberField key={side} glyph={<span className="text-11">{side[0]}</span>} label={`${side} stroke`} value={px(widths[at] * unit)} onCommit={(css) => setWidths(widths.map((one, i) => (i === at ? number(css) / unit : one)))} />
          ))}
        </div>
      ) : null}
      <Choice
        label="Stroke style"
        value={current.style}
        options={[
          { value: "solid", title: "Solid", icon: <span className="text-11">Solid</span> },
          { value: "dashed", title: "Dashed", icon: <span className="text-11">Dashed</span> },
          { value: "dotted", title: "Dotted", icon: <span className="text-11">Dotted</span> },
        ]}
        onChange={(style) => onChange({ ...current, style: style as Border["style"] })}
      />
    </>
  );
}

// ---- Text

/** A text's shadow (`text-shadow`, kept as the CSS, in pixels as the words are): offset, blur and colour. A plus until it has one. */
export function TextShadowSection({ value, onChange }: { value: string | undefined; onChange: (value: string | undefined) => void }) {
  const [one] = parseShadows(value ?? "");
  const put = (patch: Partial<Shadow>) => {
    const next = { x: patch.x ?? one?.x ?? 0, y: patch.y ?? one?.y ?? 1, blur: patch.blur ?? one?.blur ?? 2, color: patch.color ?? one?.color ?? "rgba(0, 0, 0, 0.25)" };
    onChange(`${next.x}px ${next.y}px ${next.blur}px ${next.color}`);
  };
  return (
    <Section title="Text shadow" applied={!!one} onAdd={() => put({})} action={<PanelButton label="Remove text shadow" onClick={() => onChange(undefined)}>−</PanelButton>}>
      <Row>
        <NumberField glyph={<span className="text-11">X</span>} label="Text shadow X" value={px(one?.x ?? 0)} onCommit={(css) => put({ x: number(css) })} />
        <NumberField glyph={<span className="text-11">Y</span>} label="Text shadow Y" value={px(one?.y ?? 0)} onCommit={(css) => put({ y: number(css) })} />
      </Row>
      <Row>
        <NumberField glyph={<span className="text-11">B</span>} label="Text shadow blur" caption="Blur" value={px(one?.blur ?? 0)} onCommit={(css) => put({ blur: Math.max(0, number(css)) })} />
        <TokenColourField label="Text shadow colour" caption="Colour" value={asRgb(one?.color ?? "rgba(0, 0, 0, 0.25)")} onCommit={(css) => put({ color: css })} />
      </Row>
    </Section>
  );
}
