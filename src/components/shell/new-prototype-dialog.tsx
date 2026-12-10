"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { ModalStep, MotionStepModal, StatusStep } from "@/components/motion";
import { FlowIcon, LargePhoneIcon, UserIcon } from "@/components/shell/nav-icons";
import { Button } from "@/components/ui/button";
import { CheckMark } from "@/components/ui/check-mark";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { fieldClass } from "@/components/ui/dialog-form";
import { useStudioData } from "@/lib/data/studio-store";
import { linkProblem } from "@/lib/links";
import { TERMINAL_HOST, type Area, type Starts } from "@/lib/terminal";

/**
 * What making a prototype goes through, in order: each is a stage of the /newprototype script, which says which it is at (`STEP: install`,
 * relayed by the helper). The last is this page's own: the studio reads its list again and opens the new prototype.
 */
const STEPS = [
  { id: "templates", label: "Getting the latest templates" },
  { id: "website", label: "Updating the website's code" },
  { id: "copy", label: "Copying the template" },
  { id: "install", label: "Installing packages" },
  { id: "start", label: "Starting the prototype" },
  { id: "open", label: "Opening it in the studio" },
];

/**
 * Starts a project or a prototype in the workspace's prototypes. Step 0 asks which: a project, or a prototype of the public
 * website (acquisition) or of the account. A project is a name and a team and is made at once: a folder with a canvas, opened
 * on it. A prototype goes on to what to start from (that part of the site's templates, and blank; choosing one moves on), its name
 * and the team it belongs to, then the making of it. The local helper (`scripts/terminal-server.mjs`) runs the /newprototype
 * script and tells this which step it is on, which the third step shows as its title, under a badge. When it is done the
 * badge turns to a green tick, which stays on screen while the page for the new prototype loads. The agent panel stays
 * closed: it opens when asked for.
 */
export function NewPrototypeDialog({ starts, onClose }: { starts: Starts; onClose: () => void }) {
  const { teams } = useStudioData();
  const pathname = usePathname();
  const onTeam = /^\/teams\/([a-z0-9-]+)/.exec(pathname)?.[1];
  // The step showing (0 project or prototype, 1 the templates, 2 the name and team, 3 the making of it), and what was chosen: going back keeps it.
  const [step, setStep] = useState(0);
  const [project, setProject] = useState(false);
  const [area, setArea] = useState<Area>("acquisition");
  const [template, setTemplate] = useState(starts.default);
  const [name, setName] = useState("");
  const [team, setTeam] = useState(teams.some((item) => item.slug === onTeam) ? (onTeam ?? "") : (teams[0]?.slug ?? ""));
  // A Notion page with the brief: the agent reads it on its first run.
  const [notion, setNotion] = useState("");
  const [notionProblem, setNotionProblem] = useState<string | null>(null);
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The slug of the new prototype, once the helper is done: the badge shows its tick while the new page loads.
  const [done, setDone] = useState<string | null>(null);
  const left = useRef(false);

  const leave = (slug: string) => {
    if (left.current) return;
    left.current = true;
    // The studio still holds the list it read before this one existed, and would show a skeleton until it next looked: it is told to look again first,
    // so the page opens with the prototype in it.
    void fetch(`/api/dev-server?${new URLSearchParams({ slug, action: "found" })}`, { method: "POST" })
      .catch(() => {})
      .finally(() => window.location.assign(`/prototypes/${slug}`));
  };

  // Coming back to this page (the back button restores it as it was left) must not bring the dialog with it.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) onClose();
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, [onClose]);

  // The badge turns to a tick, and the new page is asked for at once: this one, tick and all, stays until it arrives.
  useEffect(() => {
    if (done) leave(done);
  }, [done]);

  // Settles only with a problem: on success the page is replaced.
  const create = (chosen: string) =>
    new Promise<string>((resolve) => {
      const socket = new WebSocket(`ws://${TERMINAL_HOST}/new?${new URLSearchParams({ name: name.trim(), template: chosen, team, ...(project ? { kind: "project" } : notion.trim() ? { notion: notion.trim() } : {}) })}`);
      let settled = false;
      const fail = (reason: string) => {
        settled = true;
        socket.close();
        resolve(reason);
      };
      socket.onmessage = (event) => {
        const message = JSON.parse(String(event.data)) as { step?: string; error?: string; done?: { slug: string } };
        if (message.step) setProgress(message.step);
        if (message.error) fail(message.error);
        if (message.done) {
          settled = true;
          // A project has no terminal to open: its canvas opens at once.
          if (project) return leave(message.done.slug);
          setDone(message.done.slug);
        }
      };
      socket.onclose = () => {
        if (!settled) fail("Lost the connection to the helper on this machine. Check that it is running, then try again.");
      };
    });

  const nameField = useRef<HTMLInputElement>(null);
  // The name is where to type once its step has arrived; without scrolling, since the step is still moving in.
  useEffect(() => {
    if (step === 2) nameField.current?.focus({ preventScroll: true });
  }, [step]);
  const choose = (name: string) => {
    setTemplate(name);
    setStep(2);
  };
  const kind = (isProject: boolean) => {
    setProject(isProject);
    setStep(isProject ? 2 : 1);
  };
  // This part of the site's templates, then blank. An older helper names no area: everything counts as acquisition.
  const offered = (which: Area) => starts.templates.filter((item) => item.area === which || item.area === "any" || (!item.area && which === "acquisition"));
  const pick = (which: Area) => {
    setArea(which);
    const list = offered(which);
    if (!list.some((item) => item.name === template)) setTemplate(list[0]?.name ?? "blank");
    // The account is Retention's.
    if (which === "account" && teams.some((item) => item.slug === "retention")) setTeam("retention");
    kind(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !name.trim()) return;
    const wrong = project ? null : linkProblem("notion", notion);
    setNotionProblem(wrong);
    if (wrong) return;
    setBusy(true);
    setProblem(null);
    setProgress("");
    if (!project) setStep(3);
    setProblem(await create(template));
    setBusy(false);
  };

  const kinds = (
    <ModalStep title="What are you making?" footer={<Button onClick={onClose}>Cancel</Button>}>
      <ChoiceCards
        options={[
          { label: "Acquisition", about: "Product and landing pages", icon: <LargePhoneIcon className="size-6" />, chosen: !project && area === "acquisition", onClick: () => pick("acquisition") },
          { label: "Account", about: "A subscriber's account", icon: <UserIcon className="size-6" />, chosen: !project && area === "account", onClick: () => pick("account") },
          { label: "Project", about: "A canvas to explore on", icon: <FlowIcon className="size-6" />, chosen: project, onClick: () => kind(true) },
        ]}
      />
    </ModalStep>
  );

  const first = (
    <ModalStep title="Start from" footer={<Button onClick={() => setStep(0)}>Back</Button>}>
      <div className="flex flex-col gap-1.5">
        {offered(area).map((item) => (
          <button
            key={item.name}
            type="button"
            onClick={() => choose(item.name)}
            className={`flex flex-col gap-0.5 rounded-[var(--r-md)] border px-3 py-2 text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-[var(--control-hover)] focus-visible:border-border-strong focus-visible:outline-none ${
              item.name === template ? "border-border-strong" : "border-border"
            }`}
          >
            <span className="text-16">{item.name}</span>
            {item.about ? <span className="text-12 text-foreground-muted">{item.about}</span> : null}
          </button>
        ))}
      </div>
    </ModalStep>
  );

  const second = (
    <ModalStep
      title={project ? "Name your project" : "Name your prototype"}
      subtitle={project ? undefined : template}
      problem={project ? problem : notionProblem}
      onSubmit={submit}
      footer={
        <>
          <Button onClick={() => setStep(project ? 0 : 1)}>Back</Button>
          <Button type="submit" variant="primary" disabled={!name.trim()} loading={busy}>
            Create
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <label className="flex flex-col gap-1.5 text-12 font-medium">
          Name
          <input ref={nameField} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} className={`${fieldClass} font-normal`} />
        </label>

        <label className="flex flex-col gap-1.5 text-12 font-medium">
          Team
          <select value={team} onChange={(event) => setTeam(event.target.value)} className={`${fieldClass} font-normal`}>
            {teams.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </label>

        {project ? null : (
          <label className="flex flex-col gap-1.5 text-12 font-medium">
            Notion brief <span className="font-normal text-foreground-muted">Optional</span>
            <input type="url" inputMode="url" value={notion} onChange={(event) => setNotion(event.target.value)} placeholder="Notion page address" className={`${fieldClass} font-normal`} />
          </label>
        )}
      </div>
    </ModalStep>
  );

  const third = (
    <StatusStep
      icon={<LargePhoneIcon />}
      state={done ? "done" : problem ? "failed" : "working"}
      title={done ? "Ready" : problem ? "Not made" : name.trim()}
      subtitle={template}
      problem={problem}
      footer={problem ? <Button onClick={() => setStep(2)}>Back</Button> : null}
    >
      <ol className="flex w-full max-w-64 flex-col gap-3 text-left text-14">
        {STEPS.map((item, index) => {
          const at = done ? STEPS.length - 1 : Math.max(0, STEPS.findIndex((each) => each.id === progress));
          const state = index < at ? "done" : index > at ? "later" : problem ? "failed" : "now";
          return (
            <li key={item.id} aria-current={state === "now" ? "step" : undefined} className={`flex items-center gap-3 ${state === "later" ? "text-foreground-subtle" : state === "failed" ? "text-destructive" : ""}`}>
              {state === "now" ? (
                // The one under way: its ring turns.
                <span aria-hidden className="spin size-4 shrink-0 text-foreground-muted">
                  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="block size-full">
                    <path d="M8 1a7 7 0 1 0 7 7" />
                  </svg>
                </span>
              ) : (
                <CheckMark on={state === "done"} solid />
              )}
              {item.label}
            </li>
          );
        })}
      </ol>
    </StatusStep>
  );

  return (
    <MotionStepModal open onClose={onClose} label="New" step={step} hug>
      {[kinds, first, second, third]}
    </MotionStepModal>
  );
}
