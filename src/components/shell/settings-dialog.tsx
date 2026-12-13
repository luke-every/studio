"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";

import { ModalStep, MotionStepModal } from "@/components/motion";
import { Button, IconButton } from "@/components/ui/button";
import { Dropdown } from "@/components/ui/dropdown";
import { Switch } from "@/components/ui/switch";
import { useDesktopApp, type StudioApp, type UpdateResult } from "@/lib/desktop-app";
import { blockedMessage, usePush } from "@/lib/use-push";
import { signOut, useAccount, useCanSignOut } from "@/lib/use-account";
import { useUser } from "@/lib/use-user";

import { ChevronDownIcon, ChevronRightIcon } from "./nav-icons";
import { EditProfileModal } from "./profile-modal";
import { UserAvatar } from "./user-avatar";
import { ThemeRow } from "./theme-row";
import { LOCAL_STUDIO } from "@/lib/local-mode";

/** A row's line: its name on the left, its control on the right. */
const row = "flex min-h-8 items-center justify-between gap-3";
/** One row of a group, with whatever it says beneath its line. */
const block = "flex flex-col gap-2 px-4 py-3";

/** A group of rows: a small name above, the rows in one card with a hairline between each. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="px-4 text-12 text-foreground-muted">{title}</h2>
      <div className="flex flex-col divide-y divide-divider overflow-hidden rounded-[var(--r-group)] border border-divider bg-surface-elevated">{children}</div>
    </section>
  );
}

/** Who you are in the studio: your face and name, with Log out. Edit only where no GitHub sign-in says who you are (then the name is chosen here). */
function ProfileRow({ onEdit }: { onEdit: () => void }) {
  const { name } = useUser();
  const account = useAccount();
  const canSignOut = useCanSignOut();
  return (
    <div className={block}>
      <div className={row}>
        <span className="flex min-w-0 items-center gap-3">
          <UserAvatar name={name} className="size-8" />
          <span className="truncate text-14 text-foreground">{name || "Guest"}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {name && account === null ? <Button onClick={onEdit}>Edit</Button> : null}
          {canSignOut ? <Button onClick={() => void signOut()}>Log out</Button> : null}
        </span>
      </div>
    </div>
  );
}

/** The GitHub account the Mac app is signed in as. Only in the app, and only one that can say. */
function GitHubRow() {
  const studioApp = useDesktopApp();
  const [account, setAccount] = useState<{ login: string; avatar: string | null } | null>(null);
  useEffect(() => {
    if (!studioApp?.github) return;
    let live = true;
    void studioApp.github().then((found) => live && setAccount(found));
    return () => {
      live = false;
    };
  }, [studioApp]);
  if (!account) return null;
  return (
    <div className={block}>
      <div className={row}>
        <span className="text-14 text-foreground">GitHub</span>
        <span className="flex min-w-0 items-center gap-2">
          {account.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element -- GitHub's own small picture
            <img src={account.avatar} alt="" className="size-5 shrink-0 rounded-full" />
          ) : null}
          <span className="truncate text-14 text-foreground-muted">{account.login}</span>
        </span>
      </div>
    </div>
  );
}

/** Whether this device hears about new comments. */
/**
 * In the Mac app, notifications are the app's own (it watches the studio's activity itself, `desktop/notifications.cjs`), not a browser's
 * push, which the app can't receive. macOS asks whether Studio may show them the first time one is shown: the test is that first one.
 */
function AppNotificationsRow() {
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className={block}>
      <div className={row}>
        <span className="text-14 text-foreground">Notifications</span>
        <Button
          onClick={() => {
            if (!("Notification" in window) || Notification.permission === "denied") {
              setProblem("Notifications are off for Studio. Turn them on in System Settings › Notifications › Studio.");
              return;
            }
            setProblem(null);
            new Notification("Studio", { body: "Notifications are on. Comments on your prototypes, replies and likes arrive here." });
          }}
        >
          Send a test
        </Button>
      </div>
      {problem ? <p className="text-12 text-foreground-muted">{problem}</p> : null}
    </div>
  );
}

function NotificationsRow() {
  if (useDesktopApp()) return <AppNotificationsRow />;
  return <BrowserNotificationsRow />;
}

function BrowserNotificationsRow() {
  const { state, enable, disable, test } = usePush();
  const [problem, setProblem] = useState<string | null>(null);
  const message =
    state === "unsupported"
      ? "This browser can't. On an iPhone, add the studio to your home screen first."
      : state === "blocked"
        ? problem ?? blockedMessage()
        : problem;

  return (
    <div className={block}>
      <div className={row}>
        <span className="text-14 text-foreground">Notifications</span>
        {state === "unsupported" || state === "checking" ? null : (
          <Switch
            label="Notifications"
            // A blocked browser shows as off; switching it on explains how to unblock.
            on={state === "on"}
            onChange={async (next) => {
              setProblem(null);
              if (next) setProblem(await enable());
              else await disable();
            }}
          />
        )}
      </div>
      {message ? <p className="text-12 text-foreground-muted">{message}</p> : null}
      {state === "on" ? (
        <div>
          <Button onClick={async () => setProblem((await test()) ?? "Sent. It should arrive in a moment.")}>Send a test notification</Button>
        </div>
      ) : null}
      {state === "blocked" ? (
        <div>
          <Button onClick={() => window.location.reload()}>Reload and try again</Button>
        </div>
      ) : null}
    </div>
  );
}

/** The app's Update rows: the studio itself, and the team's conventions and skills. Only in the Mac app. */
function AppUpdateRows() {
  const studioApp = useDesktopApp();
  if (!studioApp) return null;
  return (
    <>
      <UpdateRow label="App" version={studioApp.version} update={studioApp.update} />
      <UpdateRow label="Conventions" version={studioApp.conventions} update={studioApp.updateConventions} />
      {studioApp.website && studioApp.updateWebsite ? <UpdateRow label="Website" version={studioApp.website} update={studioApp.updateWebsite} /> : null}
      {studioApp.mode && studioApp.setMode ? <ModeRow mode={studioApp.mode} setMode={studioApp.setMode} /> : null}
    </>
  );
}

const MODES = [
  { value: "production", label: "Production", note: "Faster" },
  { value: "development", label: "Development", note: "Edits show at once" },
];

/** How the studio runs on this Mac. Changing it builds the studio if it needs to and starts it again: the window shows how far that has got, then comes back here. */
function ModeRow({ mode, setMode }: { mode: NonNullable<StudioApp["mode"]>; setMode: NonNullable<StudioApp["setMode"]> }) {
  const [current, setCurrent] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void mode().then((found) => live && setCurrent(found));
    return () => {
      live = false;
    };
  }, [mode]);

  async function pick(next: string) {
    if (next !== "production" && next !== "development") return;
    setProblem(null);
    const result = await setMode(next).catch(() => ({ status: "failed" as const, message: "The app didn't answer. Try again." }));
    if (result.status === "failed") setProblem(result.message);
    if (result.status === "changed" || result.status === "current") setCurrent(result.mode);
  }

  return (
    <div className={block}>
      <div className={row}>
        <span className="text-14 text-foreground">Mode</span>
        <Dropdown
          label="Mode"
          value={current}
          options={MODES}
          onPick={(next) => void pick(next)}
          align="end"
          disabled={!current}
          className="flex h-8 items-center gap-2 rounded-[var(--r-md)] border border-border bg-surface px-3 text-left text-14 text-foreground"
        >
          <span>{MODES.find((one) => one.value === current)?.label ?? ""}</span>
          <ChevronDownIcon className="size-4 shrink-0 text-foreground-subtle" />
        </Dropdown>
      </div>
      {problem ? <p className="text-12 text-destructive">{problem}</p> : null}
    </div>
  );
}

function UpdateRow({ label, version, update: run }: { label: string; version: () => Promise<string | null>; update: () => Promise<UpdateResult> }) {
  const [commit, setCommit] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "working" | "current">("idle");
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void version().then((found) => live && setCommit(found));
    return () => {
      live = false;
    };
  }, [version]);

  async function update() {
    setState("working");
    setProblem(null);
    const result = await run().catch(() => ({ status: "failed" as const, message: "The app didn't answer. Try again." }));
    if (result.status === "failed") setProblem(result.message);
    if (result.status === "current" || result.status === "updated") setCommit(result.commit);
    setState(result.status === "current" ? "current" : "idle");
  }

  return (
    <div className={block}>
      <div className={row}>
        <span className="flex min-w-0 items-center gap-2">
          <span className="text-14 text-foreground">{label}</span>
          <span className="truncate text-12 text-foreground-muted">{state === "current" ? "Up to date" : state === "working" ? "Checking" : commit}</span>
        </span>
        <Button onClick={() => void update()} loading={state === "working"} disabled={state === "working"}>
          Update
        </Button>
      </div>
      {problem ? <p className="text-12 text-destructive">{problem}</p> : null}
    </div>
  );
}

/** Which build of the studio this is, and a way to read what changed. Empty when running locally. */
function VersionRow() {
  const commit = process.env.NEXT_PUBLIC_STUDIO_COMMIT;
  const change = process.env.NEXT_PUBLIC_STUDIO_CHANGE;
  const repo = process.env.NEXT_PUBLIC_STUDIO_REPO;
  const built = process.env.NEXT_PUBLIC_STUDIO_BUILT;
  const date = built ? new Date(built).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

  return (
    <div className={block}>
      <div className={row}>
        <span className="text-14 text-foreground">Version</span>
        <span className="text-12 text-foreground-muted">{commit ? `${commit.slice(0, 7)} · ${date}` : "Running locally"}</span>
      </div>
      {change ? <p className="text-12 text-foreground-muted">{change}</p> : null}
      {repo ? (
        <div>
          <a href={`https://github.com/${repo}/commits/main`} target="_blank" rel="noreferrer" className="text-12 text-foreground-muted transition-colors duration-[var(--dur-instant)] hover:text-foreground">
            See changes
          </a>
        </div>
      ) : null}
    </div>
  );
}

type ServiceAction = "start" | "stop" | "restart";
type ServiceRow = { id: string; name: string; port: number | null; running: boolean; actions: ServiceAction[] };

const actionLabel: Record<ServiceAction, string> = { start: "Start", stop: "Stop", restart: "Restart" };

/** What runs on this machine, with a way to start, stop or restart each. */
function ServicesList({ open }: { open: boolean }) {
  const [services, setServices] = useState<ServiceRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; message: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/services", { cache: "no-store" });
      if (!response.ok) return false;
      setServices(((await response.json()) as { services: ServiceRow[] }).services);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first look, then a look every few seconds while it is open
    void load();
    const timer = setInterval(() => !busy && !document.hidden && void load(), 3000);
    return () => clearInterval(timer);
  }, [open, load, busy]);

  async function act(service: ServiceRow, action: ServiceAction) {
    const key = `${service.id}:${action}`;
    setBusy(key);
    setProblem(null);
    try {
      const response = await fetch("/api/services", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: service.id, action }) });
      const result = (await response.json()) as { ok: boolean; error?: string };
      if (!result.ok) setProblem({ id: service.id, message: result.error ?? "That didn't work." });
      // The studio restarting itself goes away for a moment: wait for it to answer again.
      if (service.id === "studio" && result.ok) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        for (let tries = 0; tries < 40 && !(await load()); tries++) await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    } catch {
      setProblem({ id: service.id, message: "It didn't answer." });
    }
    await load();
    setBusy(null);
  }

  if (!services) return null;

  return (
    <ul className="flex flex-col divide-y divide-divider">
        {services.map((service) => (
          <li key={service.id} className={block}>
            <div className={row}>
              <span className="flex min-w-0 items-center gap-2">
                <span aria-hidden className={`size-2 shrink-0 rounded-full ${service.running ? "bg-success" : "bg-border-strong/40"}`} />
                <span className="truncate text-14 text-foreground">{service.name}</span>
                <span className="shrink-0 text-12 text-foreground-muted">{service.running ? (service.port ? `:${service.port}` : "") : "Stopped"}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {service.actions.map((action) => (
                  <IconButton key={action} size="sm" label={`${actionLabel[action]} ${service.name}`} tooltip={false} loading={busy === `${service.id}:${action}`} disabled={busy !== null} onClick={() => void act(service, action)}>
                    {actionLabel[action]}
                  </IconButton>
                ))}
              </span>
            </div>
            {problem?.id === service.id ? <p className="text-12 text-destructive">{problem.message}</p> : null}
          </li>
        ))}
    </ul>
  );
}

/** The same settings as a page's body, in groups, with Services as a group of its own. */
export function SettingsBody() {
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex flex-col gap-8">
      <Group title="Profile">
        <ProfileRow onEdit={() => setEditing(true)} />
        <GitHubRow />
      </Group>
      <EditProfileModal open={editing} onClose={() => setEditing(false)} />
      <Group title="Appearance">
        <ThemeRow />
      </Group>
      <Group title="Notifications">
        <NotificationsRow />
      </Group>
      <Group title="Studio">
        <AppUpdateRows />
        <VersionRow />
      </Group>
      {LOCAL_STUDIO ? (
        <Group title="Services">
          <ServicesList open />
        </Group>
      ) : null}
    </div>
  );
}

/** What can be changed about how the studio looks and behaves, and, a step in, what runs on this machine. Opened from the user menu. */
export function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  // Each time it opens it starts on the first page.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setStep(0);
  }
  // Only the studio running on this machine has services; a deployed one doesn't (the endpoint says the same).
  const hasServices = LOCAL_STUDIO;

  return (
    <MotionStepModal open={open} onClose={onClose} label="Settings" step={step} tallSteps={[0, 1]}>
      {[
        <ModalStep key="settings" title="Settings" footer={<Button onClick={onClose}>Done</Button>}>
          <div className="flex flex-col gap-6">
            <Group title="Appearance">
              <ThemeRow />
            </Group>
            <Group title="Notifications">
              <NotificationsRow />
            </Group>
            <Group title="Studio">
              {hasServices ? (
                <button type="button" onClick={() => setStep(1)} className={`${block} w-full text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-hover`}>
                  <span className={row}>
                    <span className="text-14 text-foreground">Services</span>
                    <ChevronRightIcon className="size-4 text-foreground-muted" />
                  </span>
                </button>
              ) : null}
              <AppUpdateRows />
              <VersionRow />
            </Group>
          </div>
        </ModalStep>,
        <ModalStep key="services" title="Services" footer={<Button onClick={() => setStep(0)}>Back</Button>}>
          <Group title="On this Mac">
            <ServicesList open={open && step === 1} />
          </Group>
        </ModalStep>,
      ]}
    </MotionStepModal>
  );
}
