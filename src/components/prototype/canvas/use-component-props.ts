import { useState, useEffect } from "react";
import { directOf, isPiece, isMaster } from "./helpers";
import { STUDIO_COMPONENTS } from "@/lib/design-system/components";
import { PropSpec } from "@/lib/registry/design-system";
import { designSystemOf } from "@/lib/registry/actions";
import type { FramePage } from "@/components/prototype/frame-page";
import type { Part } from "@/lib/edit-part";
import type { Piece } from "@/lib/canvas-saved";

/** The properties of the selected component: its props as the page gave them, what each can be, and the options it offers. */
export function useComponentProps({ cloud, pageFor, pagesSeen, picked, pieceByKey, pieceComponent, selected }: {
  cloud: { slug: string; version: string; } | undefined;
  pageFor: (id: string) => FramePage | null;
  pagesSeen: number;
  picked: { copyId: string; part: Part; } | null;
  pieceByKey: (key: string) => Piece | undefined;
  pieceComponent: (id: string) => string[] | undefined;
  selected: string | null;
}) {
  // A selected component's own props (what it was drawn with, read from the page), so they can be changed from its panel.
  const [rootProps, setRootProps] = useState<{ id: string; name: string; values: Record<string, string | number | boolean> } | null>(null);
  // A component drawn directly has no page to ask: its props are its baseline with what was changed laid over (the plain ones, which is what a field can show).
  const selectedEntry = selected ? directOf(pieceByKey(selected), cloud?.slug) : undefined;
  const directProps =
    selected && selectedEntry
      ? {
          id: selected,
          name: STUDIO_COMPONENTS.find((one) => one.id === selectedEntry.id)?.label ?? selectedEntry.id,
          values: Object.fromEntries(Object.entries({ ...selectedEntry.props, ...pieceByKey(selected)?.props }).filter(([key, value]) => key !== "theme" && ["string", "number", "boolean"].includes(typeof value))) as Record<string, string | number | boolean>,
        }
      : null;
  const propsShown = directProps ?? rootProps;
  // What each prop of the selected component can be (the options of a `variant`, say), read from the component's own file: the studio's, or the
  // prototype's own and the website's.
  const [propSpecs, setPropSpecs] = useState<{ name: string; specs: PropSpec[] } | null>(null);
  const specsOf = propsShown?.name;
  const specsFrom = cloud?.slug;
  useEffect(() => {
    if (!specsFrom || !specsOf) return undefined;
    let stale = false;
    void designSystemOf(specsFrom, specsOf).then((result) => {
      if (!stale && result.ok) setPropSpecs({ name: specsOf, specs: result.value.props });
    });
    return () => {
      stale = true;
    };
  }, [specsFrom, specsOf]);
  // A component made on the canvas says what props it takes on its own stage (see render-fork.mjs): no page to ask, nothing to look up.
  const [madeSpecs, setMadeSpecs] = useState<{ id: string; specs: PropSpec[] } | null>(null);
  const optionsOf = (key: string) => {
    const made = madeSpecs && madeSpecs.id === propsShown?.id ? madeSpecs.specs.find((one) => one.name === key) : undefined;
    if (made) return made.kind === "options" ? made.options : undefined;
    const spec = propSpecs && propSpecs.name === propsShown?.name ? propSpecs.specs.find((one) => one.name === key) : undefined;
    return spec?.kind === "options" ? spec.options : undefined;
  };
  const propsComponent = selected && isPiece(selected) && !picked && pieceByKey(selected) && !pieceByKey(selected)!.kind && !isMaster(pieceByKey(selected)) ? selected : null;
  const propsKey = JSON.stringify(pieceByKey(propsComponent ?? "")?.props ?? null);
  useEffect(() => {
    if (!propsComponent) return undefined;
    let stale = false;
    // A moment for the page to have drawn (it may have just loaded again with new props).
    const timer = window.setTimeout(async () => {
      const page = pageFor(propsComponent);
      const stage = page?.scope?.querySelector("[data-stage][data-studio-spec]");
      if (stage) {
        try {
          const specs = JSON.parse(stage.getAttribute("data-studio-spec") ?? "[]") as PropSpec[];
          const values = JSON.parse(stage.getAttribute("data-studio-values") ?? "{}") as Record<string, string | number | boolean>;
          if (stale) return;
          setMadeSpecs({ id: propsComponent, specs });
          return setRootProps({ id: propsComponent, name: pieceByKey(propsComponent)?.label ?? "", values });
        } catch {
          // A spec that doesn't parse: read as any other component.
        }
      }
      const tree = await page?.tree();
      if (!page || !tree) return;
      for (let at = 0; at < Math.min(tree.selector.length, 8); at++) {
        const part = await page.partOf(tree.selector[at], pieceComponent(propsComponent));
        if (stale) return;
        if (part?.component) return setRootProps({ id: propsComponent, name: part.component.name, values: part.component.props });
      }
      setRootProps(null);
    }, 350);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propsComponent, propsKey, pagesSeen]);
  return { optionsOf, propsShown };
}
