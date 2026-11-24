import { Page, readThemes, swatchOf, type Sheet } from "./colour.ts";
import { STUDIO_COMPONENTS } from "./components.ts";

/**
 * The components page of the design system: the studio's own components, placed on the canvas as the real thing (each is a live piece of the studio's stage, drawn by
 * the component's own file), in light and in dark, in each variant. Only the labels are drawn here, as words; nothing about how a component looks is written
 * down in this file, so there is nothing to drift: change the component and the canvas shows it. A hover can't be shown (it needs a pointer), so it isn't.
 */
const COLUMN = 168;
const LABEL_W = 136;
const PAD = 24;
const ROW_GAP = 24;
const ROW = 40;

type Row = { label: string; component: string; props: Record<string, unknown> };
type Group = { title: string; states: { name: string; props: Record<string, unknown> }[]; rows: Row[] };

const GROUPS: Group[] = [
  {
    title: "Button",
    states: [{ name: "Default", props: {} }, { name: "Disabled", props: { disabled: true } }, { name: "Loading", props: { loading: true } }],
    rows: ["primary", "secondary", "destructive", "positive"].map((variant) => ({ label: variant[0].toUpperCase() + variant.slice(1), component: "button", props: { variant, children: "Button" } })),
  },
  {
    title: "Icon button",
    states: [{ name: "Default", props: {} }, { name: "Disabled", props: { disabled: true } }],
    rows: (["md", "sm"] as const).flatMap((size) => (["primary", "secondary", "ghost"] as const).map((variant) => ({ label: `${size === "md" ? "Medium" : "Small"} · ${variant}`, component: "icon-button", props: { variant, size, label: "Add", icon: "plus" } }))),
  },
];

export function componentsSheet(tokensCss: string, themeCss: string, origin: { x: number; y: number }): Sheet {
  const { light, dark } = readThemes(tokensCss, themeCss);
  const colour = (theme: typeof light, name: string) => swatchOf(name, theme)?.css ?? "transparent";
  const page = new Page(colour(light, "--foreground"), colour(light, "--foreground-muted"), colour(light, "--background"), colour(light, "--border"), "ds-components", origin);
  const size = (id: string) => STUDIO_COMPONENTS.find((one) => one.id === id)?.size ?? { width: 96, height: 40 };

  page.text("Components", 0, 0, 600, 40, { weight: 500 });
  page.text("The studio's own components, drawn by their own files.", 0, 52, 700, 13, { color: colour(light, "--foreground-muted") });

  let top = 96;
  for (const group of GROUPS) {
    const width = PAD + LABEL_W + COLUMN * group.states.length + PAD;
    const rowsHeight = group.rows.reduce((sum) => sum + ROW, 0) + ROW_GAP * (group.rows.length - 1);
    const height = PAD + 18 + 12 + 14 + 16 + rowsHeight + PAD;
    (["light", "dark"] as const).forEach((theme, at) => {
      const colours = theme === "light" ? light : dark;
      const [ink, muted] = [colour(colours, "--foreground"), colour(colours, "--foreground-muted")];
      const x = at * (width + 24);
      const stage = page.frame(`${group.title} ${theme}`, x, top, width, height, colour(colours, "--background"), { radius: 16, stroke: colour(colours, "--border") });
      page.text(`${group.title}, ${theme}`, x + PAD, top + PAD, 400, 14, { weight: 500, color: ink, parent: stage });
      group.states.forEach((state, column) => page.text(state.name, x + PAD + LABEL_W + column * COLUMN, top + PAD + 30, 120, 11, { color: muted, parent: stage }));
      let rowTop = top + PAD + 18 + 12 + 14 + 16;
      for (const row of group.rows) {
        page.text(row.label, x + PAD, rowTop, LABEL_W - 8, 12, { color: ink, parent: stage, pitch: ROW });
        group.states.forEach((state, column) => {
          const box = size(row.component);
          // Centred on the row, since the components are not all as tall as it.
          page.component(row.component, STUDIO_COMPONENTS.find((one) => one.id === row.component)?.label ?? row.component, { ...row.props, ...state.props, theme }, x + PAD + LABEL_W + column * COLUMN, rowTop + (ROW - box.height) / 2, box, stage);
        });
        rowTop += ROW + ROW_GAP;
      }
    });
    top += height + 24;
  }
  return { frames: page.frames, pieces: page.pieces, offsets: page.offsets, drawn: [], width: PAD * 2 + 2 * (PAD + LABEL_W + COLUMN * 3 + PAD) + 24 };
}
