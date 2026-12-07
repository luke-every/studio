# Screens and flows

The canvas is where a prototype is explained to the people who build it. Everything on it is the real prototype,
drawn live from the working pages: never a screenshot, never a thumbnail. Four things, and notes on any of them.

| Thing | What it is |
| --- | --- |
| **Screen** | One reproducible state of the prototype: a page, a modal, a drawer, a menu, an error, a loading state. |
| **Flow** | An ordered run of screens, each connection naming the action that leads to the next. |
| **Component** | A reusable piece of the website, with its **states** (each state is a screen of it). |
| **Note** | Words attached to a screen, a flow or a component, optionally to one breakpoint. |

**Words on the canvas (decided Dec 2026).** The prototype's own pages, which Claude drafts into the prototype's `public/studio.json` (`flow`),
are **Screens**: they are what the prototype is, and the canvas labels them so once there are flows beside them. A **Flow**
is only a short, named path someone recorded in the studio (a section of live screens joined by "Tap …" arrows), most often
a state the pages can't describe: a modal, an error, the allergen variant. Nothing calls the whole screen map a flow.
A recorded flow still holds its own copies of its screens; pointing at the map's instead is a later step, only if the duplicates get in the way.

There is no "scenario". A short flow that starts from a condition is the same thing as a long one:
"Questionnaire" is the whole journey, "User has allergens" is the allergen question and the results page.

## Screen

The page and how to reach it: what a pushed flow's screens (`params`) and a kept state (`steps` replayed from an
origin) already are, as one shape.

```
Screen {
  id, name
  url?            an address of its own, when it isn't a screen of the prototype
  params          URL parameters that open the page on this screen
  steps?          clicks, in order, that reach it from `origin` (a state; absent for a plain page)
  origin?         the screen those steps begin from
  snapshot?       { [breakpoint]: hash }   the stored copy of the page, per breakpoint, made on first need
  restorable      false = a visual reference: shown, never offered Play
}
```

A screen is a record of its own; where it sits on the canvas stays in `offsets`, so one screen can appear in many
flows without being copied. Two screens are the same screen when their page, params, steps and origin are the same.

## Flow

```
Flow {
  id, name
  description?      one line; carries the condition ("returning customer, card expired")
  screens           screen ids, in order (one is allowed: a single screen is a flow of one)
  edges             { from, to, label? }   label is the action ("Tap Pay now"); same shape as today
  continues?        { flow, screen }       Play restores that screen's state first, then this flow
}
```

No branching view. Two flows that share screens already show the fork.

## Where things are kept

- **Screens, flows, notes**: in the version's canvas file (`canvas/<slug>/<version>.json`), as lists beside `pieces`
  and `frames`, saved by patch per object (`set` / `remove`), so two people editing different flows keep both.
  A note is one record (`{ id, on, text, by, at, breakpoint? }`), never a field of the object it is on, for the same reason.
- **The pushed flow** (`studio.json`, written by /push) stays as it is and is read as the first flow, named after the prototype.
- **Snapshots**: one file each, `canvas/<slug>/snapshots/<hash>.json`, written once and never replaced, named by the
  hash of what is in them, like a canvas picture. The screen holds only the hash. Made when a state is recorded, and for
  another breakpoint the first time it is switched to.
- **Never in the canvas file**: a snapshot. The file is read and rewritten on every save and is capped (3 MB).

## What can change after a push

Versions are immutable; a version's canvas file is not (it is the designer's work on that version, and already saved
that way). Nothing is frozen at push: a flow can be added or fixed afterwards. Screens and flows follow the canvas
file. A snapshot, once made for a version, never changes. `studio.json` is not touched by any of this.

## Limits

Per version: 200 screens, 50 flows, 20 screens a flow, 500 notes, a note 2,000 characters. A recording stops at 40 states.
Recording drops a state whose recipe is already a screen. These are checked where a patch is saved.
