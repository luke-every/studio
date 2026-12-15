"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

import { CanvasNameMenu } from "@/components/prototype/canvas-name-menu";
import { CanvasViewMenu } from "@/components/prototype/canvas-view-menu";
import { CopyDocDialog } from "@/components/prototype/copy-doc-dialog";
import { CopyImportDialog } from "@/components/prototype/copy-import-dialog";
import { CopyUpdateDialog } from "@/components/prototype/copy-update-dialog";
import { LinksDialog } from "@/components/prototype/prototype-links";
import { ArchiveDialog, DeletePrototypeDialog, DeleteVersionDialog, PrototypeMenu, RenameDialog } from "@/components/prototype/prototype-menu";
import { PushDialog } from "@/components/prototype/push-dialog";
import { RemixDialog } from "@/components/prototype/remix-dialog";
import { RequestReviewDialog } from "@/components/prototype/request-review-dialog";
import { WorkflowButton, WorkflowProvider } from "@/components/prototype/ask-menu";
import { ShareMenu } from "@/components/prototype/share-menu";
import { VersionMenu } from "@/components/prototype/version-menu";
import { SetupDialog } from "@/components/onboarding/setup-dialog";
import { SharedDocsMenu } from "@/components/share/shared-docs-menu";
import { WelcomeModal, type WelcomeMode } from "@/components/share/welcome-modal";
import { NewPrototypeDialog } from "@/components/shell/new-prototype-dialog";
import { NotificationsMenu } from "@/components/shell/notifications-menu";
import { EditProfileModal } from "@/components/shell/profile-modal";
import { SearchDialog } from "@/components/shell/search-dialog";
import { SettingsDialog } from "@/components/shell/settings-dialog";
import { TeamMenu } from "@/components/shell/team-menu";
import { UserMenu } from "@/components/shell/user-menu";
import { UserPicker } from "@/components/shell/user-picker";
import { Button } from "@/components/ui/button";
import { StudioProvider } from "@/lib/data/studio-store";
import { DEVICES } from "@/lib/phone";
import type { Prototype, PrototypeVersion, RegistrySnapshot, Team } from "@/lib/registry/types";
import { useActivity } from "@/lib/use-activity";

import type { StageEntry } from "./stage-components";

/**
 * The components that read the studio (its prototypes, its teams, the person using it). They are drawn inside a studio of their own, with one prototype and
 * nothing else, so they work where there is no studio round them (the design system canvas), and what they would save goes nowhere: a form's submit is stopped here.
 */
const luke = { login: "luke", name: "Luke" };
const version = (id: string, label: string, title: string): PrototypeVersion => ({ id, version: label, key: label.replace(".", "-"), title, changes: "Moved the button closer to the heading.", author: luke, createdAt: "2026-11-20T09:30:00Z", url: `/p/sample/${label}` });
const v10 = version("v1", "v1.0", "First pass");
const v11 = version("v2", "v1.1", "Tighter layout");
const PROTOTYPE: Prototype = {
  slug: "sample",
  teamSlug: "design",
  projectSlug: null,
  name: "Sample prototype",
  description: "A prototype to show the menus and dialogs with.",
  owner: luke,
  preview: { caption: "Sample" },
  versions: [v11, v10],
  current: v11,
  createdBy: luke,
  createdAt: "2026-11-01T09:30:00Z",
  updatedAt: "2026-11-20T09:30:00Z",
  archived: false,
};
const TEAM: Team = { slug: "design", name: "Design", remit: "", description: "", lead: luke, members: [luke], createdBy: luke, createdAt: "2026-11-01T09:30:00Z", archived: false };
const SNAPSHOT: RegistrySnapshot = { stamp: "", repoUrl: null, people: [luke], teams: [TEAM], projects: [], prototypes: [PROTOTYPE] };

function Studio({ children }: { children: ReactNode }) {
  return (
    <StudioProvider snapshot={SNAPSHOT}>
      {/* Saving is for the studio itself: pressing a form's button here does nothing. (React lets this reach through a portal, so it covers the dialogs too.) */}
      <div
        onSubmitCapture={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        {children}
      </div>
    </StudioProvider>
  );
}

/** A dialog is opened by a button, as it is where it is used; it starts closed. */
function Launcher({ label, children }: { label: string; children: (open: boolean, close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{label}</Button>
      {children(open, () => setOpen(false))}
    </>
  );
}
/** One that has no `open` of its own is there only while it is open. */
const Dialog = ({ label, children }: { label: string; children: (close: () => void) => ReactNode }) => <Launcher label={label}>{(open, close) => (open ? children(close) : null)}</Launcher>;
/** A menu sits where it is used, with room below it to open into. */
const Tight = createContext(false);
const Room = ({ children, height = 288 }: { children: ReactNode; height?: number }) => <div style={{ height, width: useContext(Tight) ? undefined : 256 }}>{children}</div>;

function Notifications() {
  const feed = useActivity();
  return (
    <div className="h-80" style={{ width: useContext(Tight) ? undefined : 320 }}>
      <NotificationsMenu feed={feed} />
    </div>
  );
}

/** Every menu, side by side in one row, each as it is on its own. */
const MENU_IDS = ["share-menu", "version-menu", "prototype-menu", "ask-menu", "canvas-name-menu", "canvas-view-menu", "notifications-menu", "user-menu", "team-menu", "shared-docs-menu"];
export function AllMenus() {
  return (
    <Tight.Provider value>
    <div className="flex items-start">
      {MENU_IDS.map((id) => {
        const entry = STUDIO_STAGE.find((one) => one.id === id);
        return entry ? <div key={id} className="shrink-0">{entry.render(entry.props)}</div> : null;
      })}
    </div>
    </Tight.Provider>
  );
}

export const STUDIO_STAGE: StageEntry[] = [
  { id: "all-menus", props: {}, render: () => <AllMenus /> },
  { id: "share-menu", props: { prominent: false }, render: ({ prominent }) => <Studio><Room><ShareMenu slug="sample" prominent={!!prominent} onPush={() => undefined} /></Room></Studio> },
  { id: "version-menu", props: {}, render: () => <Studio><Room><VersionMenu slug="sample" versions={PROTOTYPE.versions} selectedId={v11.id} onSelect={() => undefined} /></Room></Studio> },
  { id: "prototype-menu", props: {}, render: () => <Studio><Room><PrototypeMenu prototype={PROTOTYPE} version="v1.1" /></Room></Studio> },
  { id: "ask-menu", props: {}, render: () => <Studio><Room><WorkflowProvider prototype={PROTOTYPE} version="v1.1" open={false}><WorkflowButton open={false} onToggle={() => undefined} /></WorkflowProvider></Room></Studio> },
  { id: "canvas-name-menu", props: {}, render: () => <Studio><Room><CanvasNameMenu prototype={PROTOTYPE} selected={v11} onSelect={() => undefined} control={{ server: "running", setServer: () => undefined, folder: true, start: () => Promise.resolve(), stop: () => Promise.resolve() }} /></Room></Studio> },
  {
    id: "canvas-view-menu",
    props: { kind: "flow", fold: false },
    options: { kind: ["flow", "variants"] },
    render: ({ kind, fold }) => (
      <Studio>
        <Room>
          <CanvasViewMenu devices={DEVICES} on={[DEVICES[1].id]} onDevice={() => undefined} kind={kind as "flow" | "variants"} onKind={() => undefined} fold={!!fold} onFold={() => undefined} />
        </Room>
      </Studio>
    ),
  },
  { id: "notifications-menu", props: {}, render: () => <Studio><Notifications /></Studio> },
  { id: "user-menu", props: {}, render: () => <Studio><Room><UserMenu onSettings={() => undefined} /></Room></Studio> },
  { id: "team-menu", props: {}, render: () => <Studio><Room><TeamMenu /></Room></Studio> },
  { id: "shared-docs-menu", props: {}, render: () => <Studio><Room><SharedDocsMenu links={{ notion: "https://notion.so", figma: "https://figma.com", github: "https://github.com" }} /></Room></Studio> },
  { id: "rename-dialog", props: {}, render: () => <Studio><Dialog label="Rename">{(close) => <RenameDialog prototype={PROTOTYPE} onClose={close} />}</Dialog></Studio> },
  { id: "archive-dialog", props: {}, render: () => <Studio><Dialog label="Archive">{(close) => <ArchiveDialog prototype={PROTOTYPE} onClose={close} />}</Dialog></Studio> },
  { id: "delete-version-dialog", props: {}, render: () => <Studio><Dialog label="Delete version">{(close) => <DeleteVersionDialog prototype={PROTOTYPE} version="v1.1" onClose={close} />}</Dialog></Studio> },
  { id: "delete-prototype-dialog", props: {}, render: () => <Studio><Dialog label="Delete prototype">{(close) => <DeletePrototypeDialog prototype={PROTOTYPE} onClose={close} />}</Dialog></Studio> },
  { id: "links-dialog", props: {}, render: () => <Studio><Dialog label="Links">{(close) => <LinksDialog prototype={PROTOTYPE} kinds={["figma", "notion"]} onClose={close} />}</Dialog></Studio> },
  { id: "push-dialog", props: {}, render: () => <Studio><Dialog label="Push">{(close) => <PushDialog slug="sample" onClose={close} />}</Dialog></Studio> },
  { id: "request-review-dialog", props: {}, render: () => <Studio><Dialog label="Request review">{(close) => <RequestReviewDialog prototype={PROTOTYPE} version="v1.1" onClose={close} />}</Dialog></Studio> },
  { id: "new-prototype-dialog", props: {}, render: () => <Studio><Dialog label="New prototype">{(close) => <NewPrototypeDialog starts={{ templates: [{ name: "Blank", about: "Start from nothing" }, { name: "Dashboard", about: "A page of numbers" }], default: "Blank" }} onClose={close} />}</Dialog></Studio> },
  { id: "settings-dialog", props: {}, render: () => <Studio><Launcher label="Settings">{(open, close) => <SettingsDialog open={open} onClose={close} />}</Launcher></Studio> },
  { id: "setup-dialog", props: {}, render: () => <Studio><Launcher label="Get set up">{(open, close) => <SetupDialog open={open} onClose={close} />}</Launcher></Studio> },
  { id: "remix-dialog", props: {}, render: () => <Studio><Launcher label="Remix">{(open, close) => <RemixDialog slug="sample" version="v1.1" name="Sample prototype" open={open} onClose={close} />}</Launcher></Studio> },
  { id: "edit-profile-modal", props: {}, render: () => <Studio><Launcher label="Your profile">{(open, close) => <EditProfileModal open={open} onClose={close} />}</Launcher></Studio> },
  {
    id: "welcome-modal",
    props: { mode: "copy", steps: true },
    options: { mode: ["copy", "review", "dev", "share"] },
    render: ({ mode, steps }) => <Studio><Launcher label="Welcome">{(open, close) => <WelcomeModal open={open} mode={mode as WelcomeMode} steps={!!steps} onContinue={close} />}</Launcher></Studio>,
  },
  { id: "user-picker", props: {}, render: () => <Studio><Launcher label="Who is using it">{(open, close) => <UserPicker open={open} onClose={close} />}</Launcher></Studio> },
  { id: "search-dialog", props: {}, render: () => <Studio><Launcher label="Search">{(open, close) => <SearchDialog open={open} onClose={close} onOpen={() => undefined} />}</Launcher></Studio> },
  { id: "copy-doc-dialog", props: { kind: "claude" }, options: { kind: ["claude", "notion"] }, render: ({ kind }) => <Studio><Dialog label="Copy doc">{(close) => <CopyDocDialog slug="sample" name="Sample prototype" kind={kind as "claude" | "notion"} address="" onClose={close} onDone={close} />}</Dialog></Studio> },
  { id: "copy-import-dialog", props: { canPull: true }, render: ({ canPull }) => <Studio><Dialog label="Import copy">{(close) => <CopyImportDialog slug="sample" canPull={!!canPull} onClose={close} />}</Dialog></Studio> },
  { id: "copy-update-dialog", props: {}, render: () => <Studio><Dialog label="Update copy">{(close) => <CopyUpdateDialog slug="sample" onClose={close} onDone={close} />}</Dialog></Studio> },
];
