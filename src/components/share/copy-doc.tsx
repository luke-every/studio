"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Extension, Node } from "@tiptap/core";
import UndoRedo from "@tiptap/extension-history";
import Document from "@tiptap/extension-document";
import HardBreak from "@tiptap/extension-hard-break";
import Text from "@tiptap/extension-text";
import {
  Fragment,
  type Node as PMNode,
  type ResolvedPos,
} from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import {
  EditorContent,
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type Editor,
  type NodeViewProps,
} from "@tiptap/react";

import { ownText, type ContentLine } from "@/lib/content";
import { inlineOf } from "@/lib/copy-text";
import { listSharedCopy } from "@/lib/registry/actions";
import type { CopySection } from "@/lib/registry/content";

import {
  DocCommentsProvider,
  HoverComment,
  MARK,
  Marked,
  markRanges,
  miniPinElement,
  quotesOf,
  SelectionComment,
  type DocComments,
  type Quote,
} from "./doc-comments";

/**
 * The words of a version as a document laid out as the Claude copy doc is (see `copyParts` in copy-doc-build.ts): a heading for each section of
 * its copy file, and under it a table with a row for each line: what it is, the words it has, and the words suggested, which are typed into like any other text. What is typed is handed up a moment later as that line's suggestion, so the design shows it as it is written; nothing here
 * changes the version (see `src/lib/content.ts`). The shape of the document is fixed: only the words in a line can change, never which lines there are.
 */

/** The version's words, read once the document is wanted. `none`: the version carries no copy file to list. `refreshing`: what is shown is what this browser kept from last time, and the words are being read again. */
export type SharedCopy = {
  status: "idle" | "loading" | "ready" | "none";
  sections: CopySection[];
  refreshing?: boolean;
};

export { kept, keep } from "@/lib/kept";
import { kept, keep } from "@/lib/kept";

export function useSharedCopy(
  token: string,
  on: boolean,
  language = "en",
  /** Only the lines a copywriter was asked for, not every line of the copy. */
  scoped = false,
): SharedCopy {
  const key = `copy-doc:${token}:${language}${scoped ? ":asked" : ""}`;
  const [loaded, setLoaded] = useState<{
    key: string;
    sections: CopySection[] | null;
    fresh: boolean;
  } | null>(null);
  useEffect(() => {
    if (!on) return undefined;
    let stale = false;
    // What was kept is of every line, or of the lines asked for at the time: a copywriter's list is read fresh, or it shows sections they were never asked for until the read comes back.
    const before = scoped ? null : kept<CopySection[]>(key);
    if (before?.length)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- what was kept is read in the browser, after the page is there
      setLoaded((now) =>
        now?.key === key ? now : { key, sections: before, fresh: false },
      );
    void listSharedCopy(token, language, scoped).then((result) => {
      if (stale) return;
      const sections = result.ok ? result.value : null;
      if (sections?.length && !scoped) keep(key, sections);
      // The same words as are shown change nothing, so the document is not drawn again.
      setLoaded((now) =>
        now?.key === key &&
        JSON.stringify(now.sections) === JSON.stringify(sections)
          ? { ...now, fresh: true }
          : { key, sections, fresh: true },
      );
    });
    return () => {
      stale = true;
    };
  }, [token, on, language, key, scoped]);
  if (!on) return { status: "idle", sections: [] };
  if (loaded?.key !== key) return { status: "loading", sections: [] };
  return loaded.sections?.length
    ? { status: "ready", sections: loaded.sections, refreshing: !loaded.fresh }
    : { status: "none", sections: [] };
}

/** The words a line holds as the editor has them: breaks as new lines, a placeholder as its token. */
function wordsOf(node: PMNode) {
  let out = "";
  node.forEach((child) => {
    out +=
      child.type.name === "text"
        ? child.text
        : child.type.name === "hardBreak"
          ? "\n"
          : (child.attrs.token as string);
  });
  return out;
}

/** Which line of the copy file a position is in; null in a heading. */
const lineAt = ($from: ResolvedPos) =>
  $from.parent.type.name === "line"
    ? ($from.parent.attrs.index as number)
    : null;

/** The order of headings and lines, which nothing typed may change. */
const shape = (doc: PMNode) => {
  let out = "";
  doc.forEach((node) => (out += node.type.name === "line" ? "l" : "s"));
  return out;
};

const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A table of three columns, as the Claude doc's: what the line is, the words it has now, and the words suggested for it. Ruled both ways, as a Notion table is. */
const GRID = "grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_minmax(0,1fr)]";
/** In a request for translations: the line, English, what the language says now, and the words suggested for it. */
const GRID_TRANSLATING =
  "grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]";
/** Each column after the first is ruled off from the one before. */
const CELL =
  "border-l border-border px-3 py-2 transition-shadow duration-[var(--dur-fast)] ease-[var(--curve-standard)] data-[on]:shadow-[inset_0_0_0_2px_var(--content)]";

/** The languages shown as columns after English's: one column each, headed with its name and code, holding its words for each line (by the line's number). */
export type LanguageColumn = {
  id: string;
  label: string;
  words: ReadonlyMap<number, string>;
};
const NO_COLUMNS: readonly LanguageColumn[] = [];
const ColumnsContext = createContext<readonly LanguageColumn[]>(NO_COLUMNS);

/** The grid of a table with a column for each language after the three it always has. */
const templateFor = (extra: number, first: string) =>
  `${first} minmax(0,1fr) minmax(0,1fr)${" minmax(0,10rem)".repeat(extra)}`;

/** The words commented on, by line, for each editor: what its plugin marks. */
const quotesFor = new WeakMap<Editor, Map<number, Quote[]>>();

function Row({ node }: NodeViewProps) {
  const translating = node.attrs.english !== null;
  const columns = useContext(ColumnsContext);
  return (
    <NodeViewWrapper
      data-row={node.attrs.index}
      style={
        columns.length && !translating
          ? {
              gridTemplateColumns: templateFor(
                columns.length,
                "minmax(0,8rem)",
              ),
            }
          : undefined
      }
      className={`group/row relative ${columns.length && !translating ? "grid" : translating ? GRID_TRANSLATING : GRID} border-x border-b border-border transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] data-[lit]:bg-[var(--content-muted)]`}
    >
      <span
        contentEditable={false}
        data-static
        className="select-text px-3 py-2 text-12 text-foreground-subtle transition-shadow duration-[var(--dur-fast)] ease-[var(--curve-standard)] data-[on]:shadow-[inset_0_0_0_2px_var(--content)]"
      >
        {node.attrs.what}
      </span>
      {translating ? (
        <span
          contentEditable={false}
          data-static
          className={`select-text whitespace-pre-wrap ${CELL} text-14 text-foreground-muted`}
        >
          <Marked
            text={node.attrs.english as string}
            index={node.attrs.index as number}
          />
        </span>
      ) : null}
      <span
        contentEditable={false}
        data-static
        className={`select-text whitespace-pre-wrap ${CELL} text-14 text-foreground-muted`}
      >
        <Marked
          text={(translating ? node.attrs.other : node.attrs.was) as string}
          index={node.attrs.index as number}
        />
      </span>
      <NodeViewContent
        className={`min-h-6 whitespace-pre-wrap ${CELL} text-14 text-foreground outline-none transition-shadow duration-[var(--dur-fast)] ease-[var(--curve-standard)] group-data-[cursor]/row:shadow-[inset_0_0_0_2px_var(--content)]`}
      />
      {!translating
        ? columns.map((column) => (
            <span
              key={column.id}
              contentEditable={false}
              data-static
              className={`select-text whitespace-pre-wrap ${CELL} text-14 text-foreground-muted`}
            >
              {column.words.get(node.attrs.index as number) ?? ""}
            </span>
          ))
        : null}
    </NodeViewWrapper>
  );
}

/** A section's name as a heading, over the names of the columns. */
const Section = Node.create({
  name: "section",
  group: "block",
  atom: true,
  selectable: false,
  addAttributes: () => ({
    name: { default: "" },
    language: { default: "" },
    link: { default: "" },
    columns: { default: "" },
    id: { default: "" },
  }),
  renderHTML: ({ node }) => [
    "div",
    { class: "mt-8 first:mt-0", contenteditable: "false" },
    [
      "div",
      // In a document with its own scroll (the one on its own page, which says so by offering section actions) the heading stays as wide as what is seen of it, not as the table is.
      {
        class: `flex items-baseline justify-between gap-3 pb-3${node.attrs.id !== "" ? " sticky left-0 w-[100cqw]" : ""}`,
      },
      [
        "h2",
        { class: "text-16 font-medium text-foreground" },
        node.attrs.name as string,
      ],
      // Where the section is on the canvas, in the design that is shared: opens in another tab, so the document stays where it was.
      ...(node.attrs.id !== ""
        ? [
            // Two ways to look at the section, in the prototype beside the document (see `onSection`).
            [
              "span",
              { class: "flex shrink-0 items-center gap-4" },
              [
                "button",
                {
                  type: "button",
                  "data-section-action": "prototype",
                  "data-section": node.attrs.id as string,
                  class: "text-14 text-foreground-muted hover:text-foreground",
                },
                "Show in prototype",
              ],
              [
                "button",
                {
                  type: "button",
                  "data-section-action": "canvas",
                  "data-section": node.attrs.id as string,
                  class: "text-14 text-foreground-muted hover:text-foreground",
                },
                "Show on canvas",
              ],
            ],
          ]
        : node.attrs.link
          ? [
              [
                "a",
                {
                  href: node.attrs.link as string,
                  target: "_blank",
                  rel: "noreferrer",
                  class:
                    "shrink-0 text-14 text-foreground-muted hover:text-foreground",
                },
                "View on canvas",
              ],
            ]
          : []),
    ],
    // The table's own left and right edges, in the document with its own scroll: two lines that stay at the sides of what is seen while the table is wider than the room, from its top to its
    // last row (their height is set to that when the document is laid out). One pair for the table, not one for each row.
    ...(node.attrs.id !== ""
      ? [
          [
            "div",
            {
              class:
                "pointer-events-none relative z-[1] flex h-0 justify-between",
              "data-edges": "",
            },
            [
              "div",
              { class: "sticky left-0 w-0" },
              [
                "span",
                {
                  class: "absolute left-0 top-0 w-px bg-border",
                  "data-edge": "left",
                },
              ],
            ],
            [
              "div",
              { class: "sticky right-0 w-0" },
              [
                "span",
                {
                  class: "absolute right-0 top-0 w-px bg-border",
                  "data-edge": "right",
                },
              ],
            ],
          ],
        ]
      : []),
    node.attrs.language
      ? [
          "div",
          {
            class: `${GRID_TRANSLATING} border border-border text-12 text-foreground-subtle`,
          },
          ["span", { class: "px-3 py-2" }, "What"],
          ["span", { class: "border-l border-border px-3 py-2" }, "English"],
          [
            "span",
            { class: "border-l border-border px-3 py-2" },
            `Current ${node.attrs.language as string}`,
          ],
          [
            "span",
            { class: "border-l border-border px-3 py-2" },
            `Suggested ${node.attrs.language as string}`,
          ],
        ]
      : node.attrs.columns
        ? [
            "div",
            {
              class: "grid border border-border text-12 text-foreground-subtle",
              style: `grid-template-columns: ${templateFor((node.attrs.columns as string).split("\n").length, "minmax(0,8rem)")}`,
            },
            ["span", { class: "px-3 py-2" }, "What"],
            [
              "span",
              { class: "border-l border-border px-3 py-2" },
              "Current English",
            ],
            [
              "span",
              { class: "border-l border-border px-3 py-2" },
              "Suggested English",
            ],
            ...(node.attrs.columns as string)
              .split("\n")
              .map((label) => [
                "span",
                { class: "border-l border-border px-3 py-2" },
                label,
              ]),
          ]
        : [
            "div",
            {
              class: `${GRID} border border-border text-12 text-foreground-subtle`,
            },
            ["span", { class: "px-3 py-2" }, "What"],
            [
              "span",
              { class: "border-l border-border px-3 py-2" },
              "Current English",
            ],
            [
              "span",
              { class: "border-l border-border px-3 py-2" },
              "Suggested English",
            ],
          ],
  ],
});

/** `{name}` in the words: one piece, so it can be moved or taken out but never half typed. */
const Placeholder = Node.create({
  name: "placeholder",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ token: { default: "" } }),
  renderHTML: ({ node }) => [
    "span",
    { class: "rounded-[var(--r-xs)] bg-tile px-1 text-foreground-muted" },
    node.attrs.token as string,
  ],
});

const Line = Node.create({
  name: "line",
  group: "block",
  content: "inline*",
  isolating: true,
  addAttributes: () => ({
    index: { default: 0 },
    what: { default: "" },
    was: { default: "" },
    english: { default: null },
    other: { default: "" },
  }),
  // The editor reads every change of the highlight in a row and puts its own back, which takes away words highlighted in the cells that can't be typed in (to comment on them): a highlight there is left alone.
  // What has been commented on in the words that can be typed in is marked as it is in the others.
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        props: {
          decorations: (state) => {
            const marks: Decoration[] = [];
            state.doc.descendants((line, at) => {
              const quotes =
                line.type.name === "line"
                  ? quotesFor.get(editor)?.get(line.attrs.index as number)
                  : undefined;
              if (!quotes?.length)
                return line.type.name === "line" ? false : undefined;
              line.descendants((child, inside) => {
                if (!child.isText || !child.text) return;
                for (const [from, to, quote] of markRanges(
                  child.text,
                  quotes,
                )) {
                  marks.push(
                    Decoration.inline(
                      at + 1 + inside + from,
                      at + 1 + inside + to,
                      { class: MARK, "data-comment": quote.id },
                    ),
                  );
                  // Keyed by the words, so the pin made when the comment was posted is the one kept when it is saved: it springs in once.
                  marks.push(
                    Decoration.widget(
                      at + 1 + inside + to,
                      () => miniPinElement(quote),
                      {
                        side: 1,
                        key: `pin:${quote.line}:${quote.text}`,
                        stopEvent: () => true,
                        ignoreSelection: true,
                      },
                    ),
                  );
                }
              });
              return false;
            });
            return DecorationSet.create(state.doc, marks);
          },
        },
      }),
    ];
  },
  addNodeView: () =>
    ReactNodeViewRenderer(Row, {
      // A press on the cells that can't be typed in is not the editor's: left to it, it selects the whole row and takes the highlight away. The browser highlights, as anywhere on a page.
      stopEvent: ({ event }) =>
        !!(event.target as Element | null)?.closest?.(
          "[data-static], [data-thread]",
        ),
      ignoreMutation: ({ mutation }) => {
        const target = mutation.target;
        const at =
          target.nodeType === 1 ? (target as Element) : target.parentElement;
        if (mutation.type === "selection")
          return !!at?.closest("[data-static], [data-thread]");
        // As for any row: only what is typed in the words is of interest.
        const words = at?.closest("[data-node-view-content]");
        return !words || words === target;
      },
    }),
  renderHTML: ({ HTMLAttributes }) => ["div", HTMLAttributes, 0],
  addKeyboardShortcuts() {
    return {
      // Select all, inside a cell: the words of the line the cursor is in, not the whole document.
      "Mod-a": ({ editor }) => {
        const { $from } = editor.state.selection;
        return $from.parent.type.name === "line"
          ? editor.commands.setTextSelection({
              from: $from.start(),
              to: $from.end(),
            })
          : false;
      },
      // Enter goes to the next line rather than splitting this one; Shift+Enter is a break inside it.
      Enter: ({ editor }) => {
        const here = editor.state.selection.$from.before();
        let next: number | null = null;
        editor.state.doc.forEach((node, offset) => {
          if (next === null && offset > here && node.type.name === "line")
            next = offset + 1;
        });
        return next !== null ? editor.commands.setTextSelection(next) : true;
      },
    };
  },
});

/** A change that would add, remove or reorder a heading or line (pasting several lines, selecting across lines and deleting) is not made. */
const Fixed = Extension.create({
  name: "fixed",
  addProseMirrorPlugins: () => [
    new Plugin({
      filterTransaction: (tr, state) =>
        !tr.docChanged || shape(tr.doc) === shape(state.doc),
    }),
  ],
});

const EXTENSIONS = [
  Document,
  Text,
  HardBreak,
  UndoRedo,
  Section,
  Placeholder,
  Line,
  Fixed,
];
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
  language = null,
  readOnly = false,
  comments = null,
  sectionLink,
  columns = NO_COLUMNS,
  onSection,
}: {
  /** The address of a section on the canvas, when there is one to link to. */
  sectionLink?: (section: CopySection) => string | null;
  /** Comments on the lines, and the way to leave one by highlighting words. Left out, the document has none. */
  comments?: DocComments | null;
  /** Only to read: nothing can be typed. */
  readOnly?: boolean;
  sections: CopySection[];
  /** A request for translations: the name of the language written in (the columns are English, what it says now, and the words suggested). Null for English. */
  language?: string | null;
  lines: ContentLine[];
  by: string;
  /** The line chosen in the design: marked in the document, which is scrolled to it. */
  focus: number | null;
  /** The line the cursor moves into. */
  onFocusLine: (line: number | null) => void;
  /** Words typed into a line, with the words the version has for it. */
  /** Each section's heading offers to show it in the prototype beside the document, or on its canvas: this is told which. */
  onSection?: (action: "prototype" | "canvas", section: CopySection) => void;
  /** Languages shown as columns after English's (a read-only document: the columns come and go as they are turned on). */
  columns?: readonly LanguageColumn[];
  onText: (line: number, was: string, text: string) => void;
  /** The words in the cell being typed in, as they are typed (before they are kept), and null once the cursor is out of it. */
  onLive: (words: { line: number; was: string; text: string } | null) => void;
}) {
  const content = useMemo(
    () => ({
      type: "doc",
      // The suggested words start empty, as in the Claude doc: what is written there is what is suggested, and an empty cell means no change.
      content: sections.flatMap((section) => [
        {
          type: "section",
          attrs: {
            name: section.name,
            language: language ?? "",
            link: sectionLink?.(section) ?? "",
            id: onSection ? String(sections.indexOf(section)) : "",
            columns: columns.map((one) => one.label).join("\n"),
          },
        },
        // In a language the words a line had are what it says in that language, else the English it falls back to: that is what a suggestion is weighed against.
        ...section.entries.map((entry) => ({
          type: "line",
          attrs: language
            ? {
                index: entry.index,
                what: entry.what,
                was: entry.other || entry.value,
                english: entry.value,
                other: entry.other ?? "",
              }
            : { index: entry.index, what: entry.what, was: entry.value },
        })),
      ]),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the link is made from the same token each time
    [sections, language, columns, onSection],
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
    editable: !readOnly,
    extensions: EXTENSIONS,
    content,
    editorProps: {
      attributes: { class: "flex flex-col outline-none", "aria-label": "Copy" },
    },
    onUpdate: ({ editor: at }) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, PAUSE);
      // The prototype shows the words as they are typed; the suggestion itself is kept when the typing pauses.
      const { $from } = at.state.selection;
      if (at.isFocused && $from.parent.type.name === "line")
        latest.current.onLive({
          line: $from.parent.attrs.index as number,
          was: $from.parent.attrs.was as string,
          text: wordsOf($from.parent),
        });
    },
    onSelectionUpdate: ({ editor: at }) => {
      if (!at.isFocused) return;
      const line = lineAt(at.state.selection.$from);
      // The cell being typed in is outlined in the colour Content mode outlines words with in the prototype.
      at.view.dom
        .querySelectorAll("[data-cursor]")
        .forEach((row) => row.removeAttribute("data-cursor"));
      if (line !== null)
        at.view.dom
          .querySelector(`[data-row="${line}"]`)
          ?.setAttribute("data-cursor", "");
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
      editorRef.current?.view.dom
        .querySelectorAll("[data-cursor]")
        .forEach((row) => row.removeAttribute("data-cursor"));
    },
  });
  useEffect(() => {
    editorRef.current = editor;
    return () => flush();
  }, [editor, flush]);

  // What this person has suggested is put in the lines (on opening, and when a line is changed in the design); the line being typed in is left as it is.
  const suggested = useMemo(
    () =>
      new Map(
        lines.flatMap((one) =>
          one.line !== null && ownText(one, by) !== null
            ? [[one.line, ownText(one, by)!] as const]
            : [],
        ),
      ),
    [lines, by],
  );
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
      tr = tr.replaceWith(
        from,
        from + node.content.size,
        Fragment.fromArray(
          inlineOf(want).map((one) => state.schema.nodeFromJSON(one)),
        ),
      );
    });
    if (tr.docChanged) view.dispatch(tr.setMeta("addToHistory", false));
  }, [editor, suggested]);

  // Each table's edges are as tall as the table: from where they start to the bottom of its last row, measured again as the room or the words change.
  useEffect(() => {
    if (!editor || !onSection) return undefined;
    const root = editor.view.dom;
    const fit = () => {
      const kids = [...root.children];
      kids.forEach((section, at) => {
        const edges = [...section.querySelectorAll<HTMLElement>("[data-edge]")];
        if (!edges.length) return;
        let end = at + 1;
        while (end < kids.length && !kids[end].querySelector("[data-edges]"))
          end++;
        const height = Math.max(
          0,
          kids[end - 1].getBoundingClientRect().bottom -
            edges[0].getBoundingClientRect().top,
        );
        edges.forEach((edge) => (edge.style.height = `${height}px`));
      });
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(root);
    return () => watch.disconnect();
  }, [editor, onSection, sections, columns]);

  // A line chosen in the design is marked here, and the document goes to it.
  useEffect(() => {
    if (!editor) return;
    const root = editor.view.dom;
    root
      .querySelectorAll("[data-lit]")
      .forEach((row) => row.removeAttribute("data-lit"));
    const row =
      focus === null ? null : root.querySelector(`[data-row="${focus}"]`);
    if (!row) return;
    row.setAttribute("data-lit", "");
    row.scrollIntoView({
      block: "nearest",
      behavior: reducedMotion() ? "auto" : "smooth",
    });
  }, [editor, focus]);

  // The words commented on are marked in the cells that are typed in: told to the editor, which draws them.
  useEffect(() => {
    if (!editor) return;
    const quotes = new Map<number, Quote[]>();
    for (const section of sections)
      for (const entry of section.entries) {
        const some = quotesOf(comments, entry.index);
        if (some.length) quotes.set(entry.index, some);
      }
    quotesFor.set(editor, quotes);
    editor.view.dispatch(
      editor.state.tr.setMeta("addToHistory", false).setMeta("quotes", true),
    );
  }, [editor, sections, comments]);
  const wrap = useRef<HTMLDivElement>(null);
  return (
    <DocCommentsProvider value={comments}>
      <ColumnsContext.Provider value={columns}>
        <div
          ref={wrap}
          // A read-only document has no cursor to say which line it is on, so a tap on a row says so (the prototype beside it goes there).
          onClick={
            readOnly
              ? (event) => {
                  const action = (event.target as Element).closest?.(
                    "[data-section-action]",
                  );
                  if (action && onSection) {
                    const section =
                      sections[Number(action.getAttribute("data-section"))];
                    if (section)
                      onSection(
                        action.getAttribute("data-section-action") as
                          "prototype" | "canvas",
                        section,
                      );
                    return;
                  }
                  // Words being selected (to comment on) are not a tap on the row.
                  if (!window.getSelection()?.isCollapsed) return;
                  const row = (event.target as Element).closest?.("[data-row]");
                  // The cell tapped is outlined in the orange Content mode uses, and the one before it is let go of.
                  const cell = (event.target as Element).closest?.(
                    "[data-static], [data-node-view-content]",
                  );
                  event.currentTarget
                    .querySelectorAll("[data-on]")
                    .forEach((one) => one.removeAttribute("data-on"));
                  if (row && cell && row.contains(cell))
                    cell.setAttribute("data-on", "");
                  const line = row ? Number(row.getAttribute("data-row")) : NaN;
                  if (Number.isInteger(line)) onFocusLine(line);
                }
              : undefined
          }
        >
          <EditorContent editor={editor} />
        </div>
        {comments ? (
          <SelectionComment container={wrap} comments={comments} />
        ) : null}
        {comments ? (
          <HoverComment container={wrap} comments={comments} />
        ) : null}
      </ColumnsContext.Provider>
    </DocCommentsProvider>
  );
}
