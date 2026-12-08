import { ArrowIcon, EllipseIcon, PolygonIcon, StarIcon, FrameIcon, SectionIcon, LineIcon, RectangleIcon } from "@/components/shell/nav-icons";
import type { ToolOption } from "../tool-group";

/** The bar's frame menu: a frame to start from, or a section to hold frames. */
export const FRAME_OPTIONS: ToolOption[] = [
  { id: "frame", label: "Frame", icon: <FrameIcon className="size-4" />, shortcut: "F" },
  { id: "section", label: "Section", icon: <SectionIcon className="size-4" />, shortcut: "⇧S" },
];

/** The bar's shapes menu: what each draws. */
export const SHAPE_OPTIONS: ToolOption[] = [
  { id: "rectangle", label: "Rectangle", icon: <RectangleIcon className="size-4" />, shortcut: "R" },
  { id: "line", label: "Line", icon: <LineIcon className="size-4" />, shortcut: "L" },
  { id: "arrow", label: "Arrow", icon: <ArrowIcon className="size-4" />, shortcut: "⇧L" },
  { id: "ellipse", label: "Ellipse", icon: <EllipseIcon className="size-4" />, shortcut: "O" },
  { id: "polygon", label: "Polygon", icon: <PolygonIcon className="size-4" /> },
  { id: "star", label: "Star", icon: <StarIcon className="size-4" /> },
];
