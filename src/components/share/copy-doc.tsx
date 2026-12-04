"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Extension, Node } from "@tiptap/core";
import UndoRedo from "@tiptap/extension-history";
import Document from "@tiptap/extension-document";
import HardBreak from "@tiptap/extension-hard-break";
import Text from "@tiptap/extension-text";
import { Fragment, type Node as PMNode, type ResolvedPos } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { EditorContent, NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type Editor, type NodeViewProps } from "@tiptap/react";

import { ownText, type ContentLine } from "@/lib/content";
import { inlineOf } from "@/lib/copy-text";
import { listSharedCopy } from "@/lib/registry/actions";
import type { CopySection } from "@/lib/registry/content";

/**
 * The words of a version as a document laid out as the Claude copy doc is (see `copyParts` in copy-doc-build.ts): a heading for each section of
 * its copy file, and under it a table with a row for each line: what it is, the words it has, and the words suggested, which are typed into like any other text. What is typed is handed up a moment later as that line's suggestion, so the design shows it as it is written; nothing here
 * changes the version (see `src/lib/content.ts`). The shape of the document is fixed: only the words in a line can change, never which lines there are.
 */

/** The version's words, read once the document is wanted. `none`: the version carries no copy file to list. */
export type SharedCopy = { status: "idle" | "loading" | "ready" | "none"; sections: CopySection[] };

export function useSharedCopy(token: string, on: boolean): SharedCopy {
  const [loaded, setLoaded] = useState<{ token: string; sections: CopySection[] | null } | null>(null);
  useEffect(() => {
    if (!on) return undefined;
    let stale = false;
    void listSharedCopy(token).then((result) => {
      if (!stale) setLoaded({ token, sections: result.ok ? result.value : null });
    });
    return () => {
      stale = true;
    };
  }, [token, on]);
  if (!on) return { status: "idle", sections: [] };
  if (loaded?.token !== token) return { status: "loading", sections: [] };
  return loaded.sections?.length ? { status: "ready", sections: loaded.sections } : { status: "none", sections: [] };
}

/** The words a line holds as the editor has them: breaks as new lines, a placeholder as its token. */
function wordsOf(node: PMNode) {
  let out = "";
  node.forEach((child) => {
    out += child.type.name === "text" ? child.text : child.type.name === "hardBreak" ? "\n" : (child.attrs.token as string);
  });
  return out;
}

/** Which line of the copy file a position is in; null in a heading. */
const lineAt = ($from: ResolvedPos) => ($from.parent.type.name === "line" ? ($from.parent.attrs.index as number) : null);

/** The order of headings and lines, which nothing typed may change. */
const shape = (doc: PMNode) => {
  let out = "";
  doc.forEach((node) => (out += node.type.name === "line" ? "l" : "s"));
  return out;
};

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A table of three columns, as the Claude doc's: what the line is, the words it has now, and the words suggested for it. Ruled both ways, as a Notion table is. */
const GRID = "grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_minmax(0,1fr)]";
/** Each column after the first is ruled off from the one before. */
const CELL = "border-l border-border px-3 py-2";

function Row({ node }: NodeViewProps) {
  return (
    <NodeViewWrapper data-row={node.attrs.index} className={`group/row ${GRID} border-x border-b border-border transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] data-[lit]:bg-[var(--content-muted)]`}>
      <span contentEditable={false} className="select-none px-3 py-2 text-12 text-foreground-subtle">
        {node.attrs.what}
      </span>
      <span contentEditable={false} className={`select-none whitespace-pre-wrap ${CELL} text-14 text-foreground-muted`}>
        {node.attrs.was}
      </span>
      <NodeViewContent className={`min-h-6 whitespace-pre-wrap ${CELL} text-14 text-foreground outline-none transition-shadow duration-[var(--dur-fast)] ease-[var(--curve-standard)] group-data-[cursor]/row:shadow-[inset_0_0_0_2px_var(--content)]`} />
    </NodeViewWrapper>
  );
}

/** A section's name as a heading, over the names of the columns. */
const Section = Node.create({
  name: "section",
  group: "block",
  atom: true,
  selectable: false,
  addAttributes: () => ({ name: { default: "" } }),
  renderHTML: ({ node }) => [
    "div",
    { class: "mt-8 first:mt-0", contenteditable: "false" },
    ["h2", { class: "pb-3 text-16 font-medium text-foreground" }, node.attrs.name as string],
    ["div", { class: `${GRID} border border-border text-12 text-foreground-subtle` }, ["span", { class: "px-3 py-2" }, "What"], ["span", { class: "border-l border-border px-3 py-2" }, "Current English"], ["span", { class: "border-l border-border px-3 py-2" }, "Suggested English"]],
  ],
});

/** `{name}` in the words: one piece, so it can be moved or taken out but never half typed. */
const Placeholder = Node.create({
  name: "placeholder",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ token: { default: "" } }),
  renderHTML: ({ node }) => ["span", { class: "rounded-[var(--r-xs)] bg-tile px-1 text-foreground-muted" }, node.attrs.token as string],
});

const Line = Node.create({
  name: "line",
  group: "block",
  content: "inline*",
  isolating: true,
  addAttributes: () => ({ index: { default: 0 }, what: { default: "" }, was: { default: "" } }),
  addNodeView: () => ReactNodeViewRenderer(Row),
  renderHTML: ({ HTMLAttributes }) => ["div", HTMLAttributes, 0],
  addKeyboardShortcuts() {
    return {
      // Select all, inside a cell: the words of the line the cursor is in, not the whole document.
      "Mod-a": ({ editor }) => {
        const { $from } = editor.state.selection;
        return $from.parent.type.name === "line" ? editor.commands.setTextSelection({ from: $from.start(), to: $from.end() }) : false;
      },
      // Enter goes to the next line rather than splitting this one; Shift+Enter is a break inside it.
      Enter: ({ editor }) => {
        const here = editor.state.selection.$from.before();
        let next: number | null = null;
        editor.state.doc.forEach((node, offset) => {
          if (next === null && offset > here && node.type.name === "line") next = offset + 1;
        });
        return next !== null ? editor.commands.setTextSelection(next) : true;
      },
    };
  },
});

/** A change that would add, remove or reorder a heading or line (pasting several lines, selecting across lines and deleting) is not made. */
const Fixed = Extension.create({
  name: "fixed",
  addProseMirrorPlugins: () => [new Plugin({ filterTransaction: (tr, state) => !tr.docChanged || shape(tr.doc) === shape(state.doc) })],
});

const EXTENSIONS = [Document, Text, HardBreak, UndoRedo, Section, Placeholder, Line, Fixed];
/** Typing is handed up when it pauses this long, or at once when the cursor leaves. */
const PAUSE = 600;

export function CopyDoc({
  sections,
  lines,
  by,
  focus,
  onFocusLine,
  onText,
  onLive,
}: {
  sections: CopySection[];
  lines: ContentLine[];
  by: string;
  /** The line chosen in the design: marked in the document, which is scrolled to it. */
  focus: number | null;
  /** The line the cursor moves into. */
  onFocusLine: (line: number | null) => void;
  /** Words typed into a line, with the words the version has for it. */
  onText: (line: number, was: string, text: string) => void;
  /** The words in the cell being typed in, as they are typed (before they are kept), and null once the cursor is out of it. */
  onLive: (words: { line: number; was: string; text: string } | null) => void;
}) {
  const content = useMemo(
    () => ({
      type: "doc",
      // The suggested words start empty, as in the Claude doc: what is written there is what is suggested, and an empty cell means no change.
      content: sections.flatMap((section) => [
        { type: "section", attrs: { name: section.name } },
        ...section.entries.map((entry) => ({ type: "line", attrs: { index: entry.index, what: entry.what, was: entry.value } })),
      ]),
    }),
    [sections],
  );
  // What was last handed up (or put in from outside) for each line: only what differs from it is a change. A line not here has nothing suggested.
  const handed = useRef(new Map<number, string>());
  const timer = useRef<number | undefined>(undefined);
  const reported = useRef<number | null>(null);
  const latest = useRef({ onText, onFocusLine, onLive });
  useEffect(() => {
    latest.current = { onText, onFocusLine, onLive };
  });

  const editorRef = useRef<Editor | null>(null);
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    editorRef.current?.state.doc.forEach((node) => {
      if (node.type.name !== "line") return;
      const index = node.attrs.index as number;
      const words = wordsOf(node);
      if (words === (handed.current.get(index) ?? "")) return;
      handed.current.set(index, words);
      latest.current.onText(index, node.attrs.was as string, words);
    });
  }, []);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: EXTENSIONS,
    content,
    editorProps: { attributes: { class: "flex flex-col outline-none", "aria-label": "Copy" } },
    onUpdate: ({ editor: at }) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, PAUSE);
      // The prototype shows the words as they are typed; the suggestion itself is kept when the typing pauses.
      const { $from } = at.state.selection;
      if (at.isFocused && $from.parent.type.name === "line") latest.current.onLive({ line: $from.parent.attrs.index as number, was: $from.parent.attrs.was as string, text: wordsOf($from.parent) });
    },
    onSelectionUpdate: ({ editor: at }) => {
      if (!at.isFocused) return;
      const line = lineAt(at.state.selection.$from);
      // The cell being typed in is outlined in the colour Content mode outlines words with in the prototype.
      at.view.dom.querySelectorAll("[data-cursor]").forEach((row) => row.removeAttribute("data-cursor"));
      if (line !== null) at.view.dom.querySelector(`[data-row="${line}"]`)?.setAttribute("data-cursor", "");
      if (line === reported.current) return;
      reported.current = line;
      // Words typed in the cell left behind are kept by now; the prototype stops drawing them as typed.
      latest.current.onLive(null);
      latest.current.onFocusLine(line);
    },
    onBlur: () => {
      flush();
      // Tapping into the same cell again is a new arrival: its element is marked in the prototype once more.
      reported.current = -1;
      latest.current.onLive(null);
      editorRef.current?.view.dom.querySelectorAll("[data-cursor]").forEach((row) => row.removeAttribute("data-cursor"));
    },
  });
  useEffect(() => {
    editorRef.current = editor;
    return () => flush();
  }, [editor, flush]);

  // What this person has suggested is put in the lines (on opening, and when a line is changed in the design); the line being typed in is left as it is.
  const suggested = useMemo(() => new Map(lines.flatMap((one) => (one.line !== null && ownText(one, by) !== null ? [[one.line, ownText(one, by)!] as const] : []))), [lines, by]);
  useEffect(() => {
    if (!editor) return;
    const { state, view } = editor;
    const typing = view.hasFocus() ? lineAt(state.selection.$from) : null;
    let tr = state.tr;
    state.doc.forEach((node, offset) => {
      if (node.type.name !== "line") return;
      const index = node.attrs.index as number;
      if (index === typing) return;
      const want = suggested.get(index) ?? "";
      handed.current.set(index, want);
      if (wordsOf(node) === want) return;
      const from = tr.mapping.map(offset + 1);
      tr = tr.replaceWith(from, from + node.content.size, Fragment.fromArray(inlineOf(want).map((one) => state.schema.nodeFromJSON(one))));
    });
    if (tr.docChanged) view.dispatch(tr.setMeta("addToHistory", false));
  }, [editor, suggested]);

  // A line chosen in the design is marked here, and the document goes to it.
  useEffect(() => {
    if (!editor) return;
    const root = editor.view.dom;
    root.querySelectorAll("[data-lit]").forEach((row) => row.removeAttribute("data-lit"));
    const row = focus === null ? null : root.querySelector(`[data-row="${focus}"]`);
    if (!row) return;
    row.setAttribute("data-lit", "");
    row.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
  }, [editor, focus]);

  return <EditorContent editor={editor} />;
}
