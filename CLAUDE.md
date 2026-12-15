# Studio

An internal tool for a small product design team. It is where work in progress
lives: prototypes, the question each one is trying to answer, how they evolved,
and the alternative directions people took.

Stack: Next.js (App Router) · TypeScript · Tailwind CSS · Motion for React ·
CSS-variable design tokens · Git · Vercel.

---

## Motion is currently OFF

`MOTION_ENABLED` in `src/lib/motion/config.ts` is `false`. Every state change
is instant: no route transition, no shared-element travel, no layout
animation, no enter/exit easing. Layers still mount, unmount and trap focus.

The vocabulary, tokens and primitives below all read that flag and stay in
place, so motion can be reintroduced **one interaction at a time** and judged
on its own merits. Do not flip the flag back on wholesale.

Reintroduced so far: `hover-lift` (a CSS preset in `src/styles/motion.css`) on
the feed tiles. It animates even with the flag off; its timing is
`--lift-duration` / `--lift-curve`. `like` (CSS in `src/styles/motion.css`, the count rolling via the `emphasis` register) on the comment like button: a bloom and burst on press, nothing on load. `tip-in` / `tip-out` (CSS in `src/styles/motion.css`, `--tip-travel` / `--tip-scale` / `--tip-blur`) on the tip beside the prototype on a review page (`src/components/share/review-welcome.tsx`): after the welcome dialog it slides in from the prototype's left side, growing out of a little blur, and goes back the way it came; with reduced motion it only fades. `tick-draw` (CSS in `src/styles/motion.css`, `--tick-duration`) on the choices in Request review (the due chips, the variation cards): the tick inside its circle is drawn as it is chosen, nothing on load; with reduced motion the tick just appears. `shell-slide` (`ShellFrame` and `Sidebar`'s `away`, `src/components/shell`) on opening a prototype from a laptop up: the side nav slides off the left edge as the body widens to the whole window, 12px of room left on every side (12px above, below and right with the nav), on `--dur-standard` / `--curve-standard` (plain CSS transitions, none with reduced motion); going back reverses it. Opening the canvas does the same to the body: its 12px, corners and line go (`data-canvas` on the document, set by the prototype page). The canvas (flow or variants): a quiet loader in the middle while its pages load,
then every screen arrives together with `stagger-in`, left to right. `feed-enter` on the feed grid: the first two rows (two tiles on a phone) stagger in left to right, and each tile's preview holds a pulsing skeleton until the picture or live prototype has loaded. `welcome-in` / `welcome-out` (CSS in `src/styles/motion.css`) on the door at `/unlock`: Sign in with GitHub (or, for someone not in yet, Ask to join), then the studio, as one continuous screen (`src/components/welcome`). Each step staggers in top to bottom from large and blurred, rising from a little below (`--welcome-rise`); the whole step shrinks, blurs and fades out. Above it, the studio's star (`public/studio-mark.png`, 80px) floats 4px up and down on a loop (`float`, CSS in `src/styles/motion.css`, `--float-distance` / `--float-duration` / `--float-curve`, an ease-in-out sine); with reduced motion it stays still. `/splash` shows the same welcome from inside the studio. `stagger-in` on the prototype page: the info panel, then the prototype frame, arrive the same way (on a phone the info sits above the prototype, and the variants are a dropdown at the prototype's foot). The panel beside the prototype (the edit panel, dev mode's, the list of comments; in `src/components/ui/prototype-frame.tsx`): it slides in 24px from the right and fades in as the room opens for it, and leaves the same way, on `--dur-standard` / `--curve-standard` (the `normal` register); on the canvas, where a click on an element is what starts editing, it arrives when one is selected and goes when that is let go of, and with reduced motion it only fades. The workflow panel (the button beside Share) is the exception: it travels its whole width from the window's edge, clipped by the room it opens into so its left edge stays on the prototype's, on the same `--dur-standard` / `--curve-standard` as the room; on a phone it is a sheet; with reduced motion it only fades. The in-app bars on a phone preview (Opened in, `src/components/prototype/in-app-chrome.tsx`): Safari's bar shrinks to one pill as the page is scrolled down and grows back, the three buttons and the pill trading places while the page area grows and shrinks with it, all on `--dur-standard` / `--curve-standard` (plain CSS transitions, none with reduced motion). `intro-card-in` / `intro-card-out` (CSS in `src/styles/motion.css`) on the card that announces canvas mode (`src/components/prototype/canvas-intro.tsx`): once per person, it rises from the bottom left corner of the window after `--intro-wait`, growing out of a little blur, and goes back down into the corner on Dismiss or Go to canvas. `popover-in` / `popover-out` (CSS in `src/styles/motion.css`) on a comment's card: it grows out of its pin, from whichever corner of it is at the pin, as a menu does out of its control, and goes back into it the same way in reverse. `step-in-*` / `step-out-*` (CSS in `src/styles/motion.css`) on a dialog with steps (`MotionStepModal`, `src/components/motion/motion-step-modal.tsx`; the New prototype dialog is the first): a headline at the top of each step's body (no title bar), one height (`--modal-steps-height`) or the taller `--modal-steps-height-tall` for a step that asks for it (`tallSteps`), or, with `hug` (the New prototype dialog), as tall as the step showing up to `--modal-steps-height-fill`, the dialog's height easing between them, what a step holds beyond it scrolls inside the step, and moving on slides the step's body out to the left, as the next slides in from the right (back is the other way round), each fades, blurs (`--step-blur`) and moves on `--step-duration` / `--curve-standard`, the one coming starting `--step-delay` (0.1s) late, and only its body moves: its title and buttons cross-fade in place; the distance is `--step-travel` (8px, the same each way), so with reduced motion they only fade, with no delay.

`panel-swap-in` / `panel-swap-out` (CSS in `src/styles/motion.css`, `--swap-in` / `--swap-out` / `--swap-blur`) on the one panel on the right of a prototype's page (`prototype-frame.tsx`), which stands on the shell's ground (`ShellFrame`'s rail) and holds the workflow, the comments or the agent (`--comments-panel-width`, 22rem): asked for while closed it only slides in (the box travels its whole width with the body's edge, never moving up or down); asked for another while open, what it holds blurs and fades out, then the new one blurs and fades in; with reduced motion they only fade. The canvas keeps its own floating panels, and the agent there is a chat window over its bottom right corner (`terminal-window.tsx`): dragged by its bar, resized from any edge, minimised to the bar, closed; its place and size are kept in this browser.

`pull-lift` / `pull-drop` (CSS in `src/styles/motion.css`, timing `--pull-lift-duration` / `--pull-drop-duration`, the lift's spring `--pull-lift-spring` and size `--pull-scale` / `--pull-from-scale`, the drop's press and rebound `--pull-drop-dip` / `--pull-drop-rebound`) on the outline of an element being pulled out of a screen onto the canvas (alt-drag, `src/components/prototype/flow-canvas.tsx`): lifted, it fades in and grows a touch round the spot it is held at, settling on a soft spring; let go of, it is put down, pressing in, springing back past its size and settling, while it pulses until the piece is made; with reduced motion it only fades.

The welcome on a first visit from a link (`WelcomeModal`, `src/components/share/welcome-modal.tsx`: a `MotionStepModal`, the welcome, then three cards) writes its headline its own way for each mode (`welcome-title.tsx`). Dev: `Decrypted`, noise settling into the words letter by letter from the left (JS, `decryptTick` / `decryptStep` / `decryptWait` in `src/lib/motion/tokens.ts`). Copy: `Underlined`, "copywriting" in bold with two marker strokes drawn under it, one after the other, behind the words (`stroke-draw`, CSS in `src/styles/motion.css`, `--stroke-duration` / `--stroke-wait` / `--stroke-stagger`) and a cursor blinking after the headline (`caret-blink`, `--caret-blink`). Review: `bubble-pop` (CSS in `src/styles/motion.css`, `--pop-*`), three comment bubbles popping in between the words. With reduced motion each is the words, or a fade. The dialog's width and height ease together between the steps (step 2 is laid out at its final width, `--modal-welcome-content`, from its first frame).

Everything below describes how motion works when it is enabled.

---

## Motion and interaction principles

Studio is a dynamic interface. Never assume a view is static.

When designing or implementing a new interaction, think:

```
CURRENT STATE  →  TRANSITION  →  DESTINATION STATE
```

and ask: **what connects these states?** Prefer continuity over replacement.

### Shared elements

When the same object exists in two states, consider whether it should visually
travel between them. Prototype preview, prototype title, version preview,
selected navigation item. Use shared layout transitions; every shared id is
declared in `src/lib/motion/layout-ids.ts`, never inline.

### Layout changes

When structure changes — grid/list, expanded/collapsed, filtering, sorting,
selection, responsive changes — animate the layout rather than snapping.

### Menus, modals and sheets

A menu must have a visible origin: it opens from the control that summoned it
and closes back into it. Modals and sheets are spatially connected to whatever
opened them. Nothing appears from nowhere.

### Navigation

No generic fade-out/fade-in between routes. Preserve visual continuity. The
user should feel they moved, not that the screen was replaced.

### Theme

A theme change is a transition between two visual states, not a colour swap.

### Restraint

Do not animate because animation is available. Motion must communicate
continuity, hierarchy, causality, state change or spatial relationship. If it
communicates none of those, remove it.

### Performance

Prefer `transform` and `opacity`. Use layout animation deliberately. Do not
animate large DOM trees at once.

### Accessibility

Always respect `prefers-reduced-motion`. Reduced motion removes movement while
preserving a clear state change — never a frozen or broken interface.

### Design quality

Never use motion to compensate for poor hierarchy. Hierarchy first; motion
reinforces the design, it does not define it.

---

## The motion vocabulary

Five registers, defined in `src/lib/motion/vocabulary.ts`. Pick by what the
change *means*:

| Register    | Use for |
| ----------- | ------- |
| `gentle`    | hover, selection, colour and theme changes |
| `normal`    | menus, popovers, navigation, list changes |
| `emphasis`  | a moment that deserves a beat — arrival, confirmation |
| `spatial`   | an object moving between contexts — card → detail, preview → focus |
| `immersive` | a change of mode — entering a prototype, entering focus mode |

Do not invent a sixth register, and do not write a bare duration or easing
value in a component. If nothing fits, question the interaction.

---

## Primitives

Reach for an existing primitive from `@/components/motion` before writing a new
animated component. The catalogue, and the reasoning behind each one, is in
`docs/motion.md`. Shared overlay behaviour (escape, scroll lock, focus trap,
focus restoration) is `useOverlayBehaviour` — never reimplemented per layer.

---

## Token discipline

- Raw values live only in `src/styles/tokens.css`.
- Semantic tokens live only in `src/styles/theme.css`.
- Motion tokens live in `src/styles/motion.css`, mirrored for JS in
  `src/lib/motion/tokens.ts`. Edit the two together.
- Components consume semantic tokens only. No hex codes, no default Tailwind
  palette (`bg-red-500` is as wrong as `#ff0000`), no magic numbers.

A future designer must be able to change theme, typography, density, corner
treatment, accent colour, timing and easing from the token layer alone,
without touching a component.

---

## Structure

Teams contain prototypes. A prototype is a name, a sentence, and a list of
versions — each version saying what changed, and keeping its own copy of the
files so older ones stay viewable.

There is no status, no tags, no context field and no separate design
question. They were metadata nobody filled in honestly, and an empty field
reads worse than no field. Do not reintroduce them without being asked.

Projects are optional folders inside a team — a view onto the team's work,
not a partition of it, so the team page always lists everything.

- `/` — recent prototypes as a quiet horizontal strip, then the teams grid.
  The strip must stay lower in the hierarchy than the teams beneath it.
- `/teams/[slug]` — the team name, a row of project folders, then every
  prototype in the team, most recently opened first.
- `/teams/[slug]/projects/[projectSlug]` — the prototypes filed into one.
- `/prototypes/[slug]` — one prototype: the thing itself, what it is, and
  its history. `?v=v0.2` opens a particular version.
- `/p/<slug>/<version>` — the prototype's own files, outside the door.
- `/r/<slug>/<request>?k=<key>` — a review request, for the person asked: the share view in review mode, no nav. The key is theirs alone and says who they are; no password, no sign-in.
- `/phone` — where a phone lands from the Add to phone code in the Mac app's Settings: add the Mac's studio to the home screen, which then opens on Live ("Live on your Mac"). On a phone a Live tile opens the prototype full screen (`/prototypes/<slug>?phone=1`) pressed and held for its controls: one sheet whose rows (Browser, Options, Language, Version) each lead to a page inside it (`PagedSheet`, `src/components/share/paged-sheet.tsx`, also the share page's Controls).

From a laptop up the nav is the side nav alone (the logo, Home, New, Search, Notifications, Collaborate, the teams, Archive and the user menu), standing on the dark page with the page itself in a lighter rounded box set into it (`src/components/shell/shell-frame.tsx`); there is no top bar. On a phone the top bar (logo, then Home's teams or breadcrumbs, search, notifications, user menu) and the tab bar remain. There is no settings page.

**One share page.** `/s/<token>`, `/d/<token>` (the same page opened on the copy document) and `/c/…` (a copywriter's link) are all `SharedPrototype`. What a person is offered comes from their role in `src/components/share/role.ts`, and nowhere else in the page. A feature two views need is a component in `components/share/` that both import (`PageHeading`, `AboutPanel`, `useDocStage`, `CopyDoc`); it is never copied into a second page. On a phone, someone viewing a share link is moved on to the prototype's own page (`/p/…?review=…&share=<token>`), the real page rather than one in a frame, and its comment script lays the studio's layer (`/s/<token>/layer`, `ShareLayer`) over it, hidden until a press and hold: the menu, the comment box and the Controls sheet.

Grid is the default arrangement everywhere, with a grid/list switcher whose
choice is remembered per scope.

**Phone-shaped previews are for thumbnails only.** They make a grid read as
a set of screens. On the detail page a prototype gets a real frame: its own
width, its own scrolling, nothing cropped, and browser fullscreen to expand.

**Every page must stay prerendered.** Nothing in `(studio)/layout.tsx` or a
page may read a cookie, a header or `useSearchParams` — any of those opts
the page out of static generation and puts a server round trip in front of
every navigation. The door is checked in middleware for this reason, and the
version parameter is read through `useSyncExternalStore`.

**The Mac app runs a production build by default** (Settings → Mode switches to development; `desktop/main.cjs`). A part of the studio that belongs to a machine (Live, Storybook, design QA, copies, export, services) is gated on `LOCAL_STUDIO` (`src/lib/local-mode.ts`), never on `NODE_ENV`, which is `production` in that build. On a Mac the layout makes pages on request (`connection()`); a deployment stays prerendered.

---

## Data rules

Full detail in `docs/registry.md`. The rules that must not be violated:

1. **Prototypes are content, not code.** They live in the content repository, never in this
   one. Adding one must never require a build or a deploy.
2. **The app is a reader.** It renders what the store holds. Critical state
   never lives only in UI state.
3. **Versions are immutable.** New state means a new version, never an edit
   and never a reused number. Each version keeps its own copy of its files,
   which is what makes the history real rather than nominal.
4. **Current is not latest** in principle — a prototype points at a version
   explicitly, even though `/push` moves that pointer forward.
5. **Never delete history.** Archive. The exceptions are the explicit **Delete** items in a prototype's menu (one version, or the whole prototype, whose confirmation says what goes: its versions on GitHub, its folder to the Trash): nothing else may delete a prototype or a version's files without being asked.
6. **Keep storage replaceable.** Components talk to `src/lib/registry`; only
   `store.ts`, `github.ts`, `read.ts` and `write.ts` know where anything lives.
7. **Keep infrastructure out of the UX.** Storage keys, tokens and cache
   tags appear nowhere in the interface.
8. **Per-person state stays client-side.** Recently opened, view mode.
9. **The studio is signed into with GitHub; nobody else signs in.** The deployed studio's door is Sign in with GitHub
   (`src/lib/session.ts`, `src/app/api/auth`), for the designers who work in it. Someone not yet in asks to join and is
   let in from the notifications (`people/access.json`); being in is being able to open the content repository, or having
   been let in. The Mac app has no door: its studio runs with the app's own GitHub sign-in, which says who you are. Reached from another device on the Wi-Fi, it lets in only a phone given a pass by the Add to phone code (`src/lib/phone-pass.ts`). Who
   you are is your GitHub account, found in `people/directory.json` by its `github` field, else by name. Everyone else
   (share, review and copy links) never signs in: authorship there is a name, chosen on the first comment, and a review
   link carries a key of its own. There is no password: its old value is the studio's key (`STUDIO_LINK_KEY`), which
   signs sessions and links and is what the Mac app and the skills send as `x-studio-password`.
10. **Setup is five environment variables** — a content repository token and
    name, the studio's key, and Studio's GitHub app's client ID and secret. Do not add another without asking.
11. **Prefer boring infrastructure.** Complexity is earned by a requirement.
12. **Every page must stay prerendered.** Nothing in `(studio)/layout.tsx`
    or a page may read a cookie, a header or `useSearchParams` — any of
    those puts a server round trip in front of every navigation.

---

## Product feel

Calm, human, visual, precise, warm, tactile, intentional, responsive.

**Visual reference: Programa.design.** Neutral and quiet. Small type, thin
hairline borders, small radii, near-monochrome, generous whitespace, and the
thumbnails doing the visual work. Colour is a signal — a status dot, a state —
never decoration.

**Sans-serif only.** One family throughout. No serif display face, no mono, except inside the terminal panel, which draws a grid of equal cells (`--font-terminal`).

Clarity, hierarchy, restraint, continuity and progressive disclosure from
Apple. Warmth, storytelling and exploration from Airbnb. Neither one's visual
styling.

**No explanatory filler.** The interface does not describe itself: no line saying what a panel, a list or a button is, no
"this is where you…", no restating the heading. A label, a count or a result is enough, and anything the person can see
stays unexplained. Add a sentence only when without it they would do the wrong thing.

It must not read as Linear, Notion, Jira, GitHub, a developer dashboard, or a
generated SaaS template. Language in the interface is written the way the team
talks — questions and reasoning, not tickets and metadata.

---

## Checks

Run before calling any stage done:

```
npm run check
```

It runs lint, `tsc --noEmit` and the build, prints nothing when all three pass,
and only the failing output when one doesn't.
