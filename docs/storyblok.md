# Storyblok

A prototype can be linked to the Storyblok story it mirrors. Storyblok is the truth for live copy; a prototype's copy is a proposal. The link is what
lets approved copy travel back as a draft, and what lets Studio say whether somebody changed the story in the meantime.

## Setup

One environment variable beyond the usual three: `STORYBLOK_TOKEN`, a personal access token with access to the space. Nothing else: the space and
story come from the address pasted into the dialog, and the region is found by trying them in turn. The interface never names the variable
(data rule 7). Until it is set, the dialog says Storyblok isn't connected yet. For the read-only stages a read-only token is enough.

## The mapping

Kept in `storyblok/<slug>.json` in the content repository: the story's ids, and for each copy line the fields it maps to.

- A **field** is addressed by the block's `_uid` and the field name, never by position, so reordering a list doesn't break it.
- Each mapping keeps a **baseline**: the field's words when the story was last read. A push compares three things (baseline, Storyblok now, the
  approved line) and refuses on a conflict instead of overwriting.
- Lines are matched to fields by their words alone (`matchCopy` in `src/lib/storyblok.ts`). One field is settled on its own. The same words in more
  than one field wait for a person; no field means the line is new; a field no line holds is only in Storyblok.
- A prototype's copy file holds its navigation, footer and every page, and a story only one page's words. A **section** of the copy is part of the story
  only if a line of it matches (or a person pulled it in with Include); the rest are listed once, as other sections, and not line by line.
- Only plain text, text areas and rich text of plain paragraphs are words. A rich text with a link, bold or a list is read but never written.
- English only. Translations (`field__i18n__de`) are ignored for now.
- Lists of blocks (reviews, FAQ items): the text of existing items can change; adding, removing and reordering are done in Storyblok.

## Stages

1. **Read and match** (built): link a story from Collaborate → Add step → Storyblok; see what matched, what is ambiguous, what is new, and which
   sections of the copy are elsewhere. Writes nothing to Storyblok.
2. **Schema snapshot** (built; in the Storyblok dialog, Fields): one file, `storyblok/schema.json`, holding every Storyblok component's fields (type, translatable) and whether each is
   **copy**. Storyblok's schema is the source of truth; the code in `every-website` is not read. A first guess is made from the field types, and a person
   corrects it once (a text field can hold a colour or a URL). Every story read already fetches the schemas, so the snapshot is compared at no cost: a
   new, removed or changed component or field shows as a short note, and the snapshot is updated when a person accepts it. `storyFields` then uses the
   snapshot's copy flags instead of guessing from types.
3. **Settle**: choose between candidates when the same words are in several places; map a line by hand; keep the choices in the mapping.
4. **Push** (built; the last step of the dialog): the story is read again, and only the chosen lines that have a field of plain words in it, differ from it,
   and sit in a field that is as it was when the story was read are written. A field somebody changed in Storyblok since is left alone and listed. One write of
   the whole story with the words changed, saved as a draft (`publish: 0`): never published. It uses `STORYBLOK_TOKEN`, so the token must be allowed to change the
   story; one that can only read gets a plain message and nothing changes. Rich text with a link, bold or a list is never written.
5. **Later**: a reference from Storyblok components to the code components that draw them (`every-website`'s `src/lib/storyblok/components.ts`), which
   would tell navigation and other global sections from page sections; and seeding a prototype's copy from a story's live words.

## Checks

`node --experimental-strip-types --no-warnings scripts/check-storyblok.mjs` covers reading a story's fields, rich text, matching (including the
same words in two places and curly against straight quotes) and reading a pasted address.
