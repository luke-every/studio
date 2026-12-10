"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Choice, Field, Glyph, NumberField, PresetMenu, Row, SelectField, Section } from "@/components/prototype/edit-fields";
import { number, px } from "@/components/prototype/frame-effects";
import type { TextStyle } from "@/components/prototype/frame-panel";
import { CloseIcon } from "@/components/shell/nav-icons";
import type { TypeStyle } from "@/lib/design-system/type-styles";

const NONE = "none";

/** The type styles, as a menu behind the four dots at the section's title: what is chosen sets all of it at once and links the text to it. */
function StylesMenu({ styles, current, onPick }: { styles: TypeStyle[]; current?: string; onPick: (style: TypeStyle | null) => void }) {
  return (
    <span className="relative grid size-6 place-items-center rounded-[var(--r-sm)] text-foreground-muted transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset hover:text-foreground">
      <Glyph>
        <circle cx="5" cy="5" r="1.75" />
        <circle cx="11" cy="5" r="1.75" />
        <circle cx="5" cy="11" r="1.75" />
        <circle cx="11" cy="11" r="1.75" />
      </Glyph>
      <select
        aria-label="Type styles"
        title="Type styles"
        value={current ?? NONE}
        onChange={(event) => onPick(styles.find((one) => one.id === event.target.value) ?? null)}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      >
        <option value={NONE}>No style</option>
        {styles.map((one) => (
          <option key={one.id} value={one.id}>
            {one.label} · {one.size}/{one.weight}
          </option>
        ))}
      </select>
    </span>
  );
}

/** What the type has besides its face, size and spacing, in a panel beside the card (as the colour picker is) behind one button: how the words are underlined, and italic. */
function DetailsButton({ text, onText }: { text: TextStyle; onText: (patch: Partial<TextStyle>) => void }) {
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const open = place !== null;

  const show = () => {
    const field = anchor.current?.getBoundingClientRect();
    if (!field) return;
    const card = anchor.current?.closest("[data-properties]")?.getBoundingClientRect();
    setPlace({ left: Math.max(8, (card?.left ?? field.left) - 280 - 8), top: Math.max(8, Math.min(field.top - 8, window.innerHeight - 200)) });
  };
  useEffect(() => {
    if (!open) return undefined;
    const close = () => setPlace(null);
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", key, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const changed = !!text.decoration;
  return (
    <>
      <button
        ref={anchor}
        type="button"
        aria-label="Type details"
        title="Type details"
        aria-expanded={open}
        // A press on it is not "outside" for the panel it opens: it toggles it.
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => (open ? setPlace(null) : show())}
        className={`grid size-7 shrink-0 place-items-center rounded-[var(--r-md)] transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${
          open ? "bg-[var(--selection)] text-[var(--selection-foreground)]" : changed ? "text-foreground hover:bg-surface-inset" : "text-foreground-muted hover:bg-surface-inset hover:text-foreground"
        }`}
      >
        <Glyph>
          <path d="M2.5 5h4M11 5h2.5M2.5 11h2M8.5 11h5" />
          <circle cx="8.75" cy="5" r="1.75" />
          <circle cx="6.5" cy="11" r="1.75" />
        </Glyph>
      </button>
      {open
        ? createPortal(
            <div
              onPointerDown={(event) => event.stopPropagation()}
              style={{ left: place.left, top: place.top }}
              role="dialog"
              aria-label="Type details"
              className="fixed z-[var(--z-popover)] flex w-70 flex-col rounded-[var(--r-tile)] border border-border bg-surface-elevated shadow-floating"
            >
              <div className="flex h-10 items-center justify-between border-b border-divider pl-4 pr-2">
                <h3 className="text-11 font-medium text-foreground">Details</h3>
                <button type="button" aria-label="Close" onClick={() => setPlace(null)} className="grid size-6 place-items-center rounded-[var(--r-sm)] text-foreground-muted hover:bg-surface-inset hover:text-foreground">
                  <CloseIcon className="size-3.5" />
                </button>
              </div>
              <div className="flex flex-col gap-3 p-4">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-11 text-foreground-muted">Decoration</span>
                  <div className="w-36">
                    <Choice
                      label="Decoration"
                      value={text.decoration ?? NONE}
                      options={[
                        { value: NONE, title: "None", icon: <Glyph><path d="M4 8h8" /></Glyph> },
                        { value: "underline", title: "Underline", icon: <span className="text-11 underline">U</span> },
                        { value: "line-through", title: "Strikethrough", icon: <span className="text-11 line-through">S</span> },
                      ]}
                      onChange={(decoration) => onText({ decoration: decoration === NONE ? "" : decoration })}
                    />
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/**
 * The type of a text, laid out as Figma's: the face, its weight and size, the line and letter spacing, then alignment with the rest behind a button. With a style applied it is
 * one row, the style, and alignment: the style is where face, size and spacing come from. The styles are a menu behind the title's four dots.
 */
export function TypographySection({ text, onText, typeStyles, sizeTokens }: { text: TextStyle; onText: (patch: Partial<TextStyle>) => void; typeStyles?: TypeStyle[]; sizeTokens?: { name: string; value: string; px: number }[] }) {
  const style = typeStyles?.find((one) => one.id === text.typeStyle);
  // A style sets all of it at once, and the text is linked to it from then on; "no style" keeps what it comes to and lets go.
  const pick = (chosen: TypeStyle | null) => onText(chosen ? { typeStyle: chosen.id, size: chosen.size, weight: chosen.weight, lineHeight: chosen.lineHeight, letterSpacing: chosen.letterSpacing, ...(chosen.family ? { family: chosen.family } : {}) } : { typeStyle: "" });
  return (
    <Section title="Typography" action={typeStyles ? <StylesMenu styles={typeStyles} current={style?.id} onPick={pick} /> : undefined}>
      {style && typeStyles ? (
        <SelectField
          label="Style"
          value={style.id}
          options={[{ value: NONE, label: "No style" }, ...typeStyles.map((one) => ({ value: one.id, label: `${one.label} · ${one.size}/${one.weight}` }))]}
          onChange={(id) => pick(typeStyles.find((one) => one.id === id) ?? null)}
        />
      ) : (
        <>
          <SelectField
            label="Font"
            // Diatype is the default: a text with no face of its own is set in it, as the website's pages are.
            value={text.family === "marist" ? "marist" : "diatype"}
            options={[
              { value: "diatype", label: "ABC Diatype" },
              { value: "marist", label: "ABC Marist" },
            ]}
            onChange={(family) => onText({ family })}
          />
          <Row>
            <SelectField
              label="Weight"
              value={`${[400, 500, 700].reduce((best, one) => (Math.abs(one - text.weight) < Math.abs(best - text.weight) ? one : best), 400)}`}
              options={[
                { value: "400", label: "Regular" },
                { value: "500", label: "Medium" },
                { value: "700", label: "Bold" },
              ]}
              onChange={(weight) => onText({ weight: Number(weight) })}
            />
            {sizeTokens ? (
              <SelectField
                label="Size"
                value={text.sizeVar && sizeTokens.some((one) => one.value === text.sizeVar) ? text.sizeVar : "custom"}
                options={[{ value: "custom", label: text.sizeVar ? "Custom" : `${px(text.size)}` }, ...sizeTokens.map((one) => ({ value: one.value, label: `${one.name} · ${one.px}` }))]}
                onChange={(value) => {
                  const token = sizeTokens.find((one) => one.value === value);
                  // Custom keeps the size it has and lets go of the token.
                  onText(token ? { size: token.px, sizeVar: token.value } : { size: text.size });
                }}
              />
            ) : (
              <NumberField
                glyph={<span className="text-11">Aa</span>}
                label="Size"
                value={px(text.size)}
                onCommit={(css) => onText({ size: Math.max(1, number(css)) })}
                trailing={<PresetMenu label="Size presets" options={[8, 10, 12, 14, 16, 18, 20, 24, 32, 40, 48, 64, 96]} onPick={(size) => onText({ size })} />}
              />
            )}
          </Row>
          {sizeTokens && !text.sizeVar ? (
            <Row>
              <NumberField glyph={<span className="text-11">Aa</span>} label="Custom size" value={px(text.size)} onCommit={(css) => onText({ size: Math.max(1, number(css)) })} />
            </Row>
          ) : null}
          <Row>
            <NumberField
              unit="number"
              caption="Line height"
              glyph={<Glyph><path d="M4.5 10.5 8 3l3.5 7.5M5.7 8h4.6M3 13.5h10" /></Glyph>}
              label="Line height"
              value={String(text.lineHeight ?? 130)}
              onCommit={(css) => onText({ lineHeight: Math.max(50, Number(css) || 130) })}
              trailing={<span className="pr-1 text-foreground-subtle">%</span>}
            />
            <NumberField
              unit="number"
              caption="Letter spacing"
              glyph={<Glyph><path d="M2.5 3v10M13.5 3v10M5.5 11 8 5l2.5 6M6.3 9.5h3.4" /></Glyph>}
              label="Letter spacing"
              value={String(text.letterSpacing ?? 0)}
              onCommit={(css) => onText({ letterSpacing: Number(css) || 0 })}
              trailing={<span className="pr-1 text-foreground-subtle">%</span>}
            />
          </Row>
        </>
      )}
      <Field caption="Alignment">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <Choice
              label="Alignment"
              value={text.align}
              options={[
                { value: "left", title: "Left", icon: <Glyph><path d="M2.5 4h11M2.5 8h7M2.5 12h9" /></Glyph> },
                { value: "center", title: "Centre", icon: <Glyph><path d="M2.5 4h11M4.5 8h7M3.5 12h9" /></Glyph> },
                { value: "right", title: "Right", icon: <Glyph><path d="M2.5 4h11M6.5 8h7M4.5 12h9" /></Glyph> },
              ]}
              onChange={(align) => onText({ align: align as TextStyle["align"] })}
            />
          </div>
          <button
            type="button"
            aria-label="Italic"
            title="Italic"
            aria-pressed={!!text.italic}
            onClick={() => onText({ italic: !text.italic })}
            className={`grid size-7 shrink-0 place-items-center rounded-[var(--r-md)] text-12 italic transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${text.italic ? "bg-[var(--selection)] text-[var(--selection-foreground)]" : "text-foreground-muted hover:bg-surface-inset hover:text-foreground"}`}
          >
            I
          </button>
          <DetailsButton text={text} onText={onText} />
        </div>
      </Field>
    </Section>
  );
}
