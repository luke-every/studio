"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";

import { ModalStep, MotionStepModal } from "@/components/motion";
import { Button, IconButton } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useDesktopApp, type UpdateResult } from "@/lib/desktop-app";
import { qrPath } from "@/lib/qr";
import { blockedMessage, usePush } from "@/lib/use-push";
import { signOut, useAccount, useCanSignOut } from "@/lib/use-account";
import { useUser } from "@/lib/use-user";

import { ChevronRightIcon } from "./nav-icons";
import { EditProfileModal } from "./profile-modal";
import { UserAvatar } from "./user-avatar";
import { ThemeRow } from "./theme-row";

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
function NotificationsRow() {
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
    </>
  );
}

/**
 * Add to phone, in the Mac app: a code a phone's camera opens this studio with, over the Wi-Fi, letting that phone in (see
 * lib/phone-pass). A fresh one each time it is shown, since a code runs out after a few minutes.
 */
function PhoneRow() {
  const studioApp = useDesktopApp();
  const [code, setCode] = useState<{ url: string; name: string } | { error: string } | "loading" | null>(null);

  const show = async () => {
    setCode("loading");
    const response = await fetch("/api/phone/code", { cache: "no-store" }).catch(() => null);
    const answer = (await response?.json().catch(() => null)) as { url: string; name: string } | { error: string } | null;
    setCode(answer ?? { error: "The studio didn't answer. Try again." });
  };

  if (!studioApp) return null;
  const qr = code && typeof code === "object" && "url" in code ? qrPath(code.url) : null;
  return (
    <div className={block}>
      <div className={row}>
        <span className="text-14 text-foreground">Add to phone</span>
        {code === null ? <Button onClick={() => void show()}>Show code</Button> : null}
      </div>
      {code === "loading" ? <p className="text-12 text-foreground-muted">Making a code</p> : null}
      {code && typeof code === "object" && "error" in code ? <p className="text-12 text-destructive">{code.error}</p> : null}
      {qr ? (
        <div className="flex items-center gap-4">
          <div className="shrink-0 rounded-[var(--r-control)] bg-[var(--qr-bg)] p-2 text-[var(--qr-fg)]">
            <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="Code to open Studio on your phone" shapeRendering="crispEdges" className="size-32">
              <path d={qr.path} fill="currentColor" />
            </svg>
          </div>
          <p className="text-12 text-foreground-muted">Scan with your phone&rsquo;s camera, on the same Wi-Fi as this Mac. It works for 10 minutes.</p>
        </div>
      ) : null}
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
              <PhoneRow />
        <VersionRow />
      </Group>
      {process.env.NODE_ENV !== "production" ? (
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
  const hasServices = process.env.NODE_ENV !== "production";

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
              <PhoneRow />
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
