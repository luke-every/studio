/**
 * The studio's own components that the design system canvas can place, as plain data: read by the browser (to list them), by the server (to read each one's
 * props from its file) and by scripts/check-design-system.mjs. `label` is the name the component is exported under. `src/components/design-system/stage-components.tsx`
 * draws each by `id`, and the check fails when the two lists differ.
 */
export const STUDIO_CANVAS = "design-system";

export type StudioComponent = {
  id: string;
  label: string;
  group: string;
  /** Where it is written, from the project's folder. */
  file: string;
  /** About how big it comes out, so a frame it is dropped into starts near that; the real size replaces it as soon as the page has said. */
  size: { width: number; height: number };
};

export const STUDIO_COMPONENTS: StudioComponent[] = [
  { id: "button", label: "Button", group: "Buttons", file: "src/components/ui/button.tsx", size: { width: 96, height: 40 } },
  { id: "icon-button", label: "IconButton", group: "Buttons", file: "src/components/ui/button.tsx", size: { width: 40, height: 36 } },
  { id: "chip", label: "Chip", group: "Status", file: "src/components/ui/chip.tsx", size: { width: 80, height: 20 } },
  { id: "dot", label: "Dot", group: "Status", file: "src/components/ui/chip.tsx", size: { width: 8, height: 8 } },
  { id: "toggle", label: "Toggle", group: "Controls", file: "src/components/ui/toggle.tsx", size: { width: 160, height: 36 } },
  { id: "check-mark", label: "CheckMark", group: "Controls", file: "src/components/ui/check-mark.tsx", size: { width: 16, height: 16 } },
];

/** Where a canvas's components are drawn: this studio's own stage for the design system, and nothing else (the stage prototype's, for any other canvas). */
export const stageOf = (slug?: string) => (slug === STUDIO_CANVAS ? "/studio-stage" : undefined);
