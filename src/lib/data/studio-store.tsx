"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  startTransition as startBackgroundTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";

import {
  createProject as createProjectAction,
  createTeam as createTeamAction,
  filePrototype as filePrototypeAction,
  deletePrototype as deletePrototypeAction,
  deleteVersion as deleteVersionAction,
  renameVersion as renameVersionAction,
  setReadyForDev as setReadyForDevAction,
  updatePrototype as updatePrototypeAction,
  registryStamp,
  type WriteResult,
} from "@/lib/registry/actions";
import { Toast, useToast, type ToastAction } from "@/components/ui/toast";
import { summariseTeam, type OpenTimes, type TeamSummary } from "@/lib/registry/select";
import type { Project, Prototype, RegistrySnapshot } from "@/lib/registry/types";
import { onPrototype, onVersion, whatChanged } from "./snapshot-changes";

/**
 * The studio's working set.
 *
 * Reads come from the registry, as a snapshot taken when the pages were made.
 * A write goes to the registry and refreshes the pages, so it is live for
 * everyone within seconds — and it never holds anyone up: a screen starts a
 * save, carries on, and gets a toast when it lands.
 *
 * Nobody signs in. What you opened, and when, never leaves your browser.
 */
type StudioContextValue = {
  teams: TeamSummary[];
  projects: Project[];
  prototypes: Prototype[];
  repoUrl: string | null;
  addTeam: (input: { name: string; remit: string; description: string }) => Promise<boolean>;
  addProject: (input: { teamSlug: string; name: string }) => Promise<boolean>;
  filePrototype: (prototypeSlug: string, projectSlug: string | null) => void;
  /**
   * Rename, move, set links or hide a prototype. Returns at once; the save
   * carries on, marking `keys` as saving until it lands, then says so in a toast.
   */
  updatePrototype: (input: Parameters<typeof updatePrototypeAction>[0], keys: string[], message?: string) => void;
  /** Rename a version, as people see it. Same way. */
  renameVersion: (input: Parameters<typeof renameVersionAction>[0], keys: string[], message?: string) => void;
  /** Mark a version ready for engineering, or take the mark back. Same way. */
  setReadyForDev: (input: Parameters<typeof setReadyForDevAction>[0], keys: string[], message?: string) => void;
  /** Take a version out of the history. Resolves when it is done and the screen has been refreshed; a problem comes back as text. */
  deleteVersion: (input: Parameters<typeof deleteVersionAction>[0], message?: string) => Promise<string | null>;
  /** Delete a whole prototype (see `deletePrototype` in write.ts). Resolves when it is done and the screen has been refreshed; a problem comes back as text. */
  deletePrototype: (input: Parameters<typeof deletePrototypeAction>[0], message?: string) => Promise<string | null>;
  /** Which saves are in flight, by the keys they were started with. */
  isSaving: (key: string) => boolean;
  /** Say something short at the top of the screen. */
  notify: (message: string, error?: boolean, action?: ToastAction) => void;
  markOpened: (prototypeSlug: string) => void;
  opened: OpenTimes;
  saving: boolean;
  error: string | null;
  dismissError: () => void;
};

/**
 * Four parts, so a component is drawn again only when what it reads changes: the registry (a new snapshot, or a save shown
 * before it lands), when each prototype was opened (every time one is), the state of saves (as each starts and settles), and
 * what can be done, which never changes. The canvas and the frame only say things (`notify`), so none of this redraws them.
 */
type StudioData = Pick<StudioContextValue, "teams" | "projects" | "prototypes" | "repoUrl">;
type StudioStatus = Pick<StudioContextValue, "isSaving" | "saving" | "error">;
type StudioActions = Omit<StudioContextValue, keyof StudioData | keyof StudioStatus | "opened">;

const DataContext = createContext<StudioData | null>(null);
const OpenedContext = createContext<OpenTimes | null>(null);
const StatusContext = createContext<StudioStatus | null>(null);
const ActionsContext = createContext<StudioActions | null>(null);

/** How often an open, visible tab asks whether somebody else has changed the registry. It also asks whenever it comes back into view. */
const CHECK_EVERY_MS = 60_000;

/**
 * A save shown before it lands. It applies to the snapshot until the save is done and a newer snapshot has replaced
 * the one on screen then (`done`), which is the server's own copy of the change; a save that fails takes it away.
 */
type Patch = { id: number; change: (prototypes: Prototype[]) => Prototype[]; done?: RegistrySnapshot };

function today() {
  return new Date().toISOString().slice(0, 10);
}

export function StudioProvider({
  snapshot,
  children,
}: {
  snapshot: RegistrySnapshot;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inFlight, setInFlight] = useState<string[]>([]);
  // Saved, but the screen hasn't caught up yet: still showing as working, so
  // the button doesn't flick back to how it was before the new data lands.
  const [settling, setSettling] = useState<{ keys: string[]; before: RegistrySnapshot } | null>(null);
  // The snapshot on screen, readable from callbacks that outlive a render.
  const shown = useRef(snapshot);
  useEffect(() => {
    shown.current = snapshot;
  }, [snapshot]);
  const toast = useToast();
  const [toastText, setToastText] = useState("");
  const [toastError, setToastError] = useState(false);
  const [toastAction, setToastAction] = useState<ToastAction>();
  const [opened, setOpened] = useState<OpenTimes>({});
  const [patches, setPatches] = useState<Patch[]>([]);
  const patchId = useRef(0);

  // A save is live for everyone as soon as it lands, so all that is left is
  // to fetch the new snapshot for this screen.
  const after = useCallback(() => startTransition(() => router.refresh()), [router]);

  const addTeam = useCallback<StudioContextValue["addTeam"]>(
    async (input) => {
      setSaving(true);
      const result = await createTeamAction(input);
      setSaving(false);
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      after();
      return true;
    },
    [after],
  );

  const addProject = useCallback<StudioContextValue["addProject"]>(
    async (input) => {
      setSaving(true);
      const result = await createProjectAction(input);
      setSaving(false);
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      after();
      return true;
    },
    [after],
  );

  // `show` is stable; `toast` is a new object each time one appears, which would change `notify` and the whole context with it.
  const showToast = toast.show;
  const notify = useCallback(
    (message: string, error = false, action?: ToastAction) => {
      setToastText(message);
      setToastError(error);
      setToastAction(action);
      showToast(!!action, error);
    },
    [showToast],
  );

  // A save that runs in the background: nothing waits for it. Its keys are
  // marked while it runs so the buttons that caused it can show it, and the
  // toast says when it is done. A failure goes to the banner.
  // `change` is how the save looks on screen: shown at once, taken away again if the save fails.
  const background = useCallback(
    (work: () => Promise<WriteResult>, keys: string[], message: string | null, change: Patch["change"]) => {
      const id = ++patchId.current;
      // Patches whose snapshot has been replaced are spent: dropped here rather than in an effect.
      setPatches((current) => [...current.filter((patch) => !patch.done || patch.done === shown.current), { id, change }]);
      setInFlight((current) => [...current, ...keys]);
      void work().then((result) => {
        setInFlight((current) => {
          const next = [...current];
          keys.forEach((key) => next.splice(next.indexOf(key), 1));
          return next;
        });
        if (!result.ok) {
          setPatches((current) => current.filter((patch) => patch.id !== id));
          return setError(result.error);
        }
        setPatches((current) => current.map((patch) => (patch.id === id ? { ...patch, done: shown.current } : patch)));
        setSettling({ keys, before: shown.current });
        after();
        if (message) notify(message);
      });
    },
    [after, notify],
  );

  const filePrototype = useCallback<StudioContextValue["filePrototype"]>(
    (prototypeSlug, projectSlug) =>
      background(() => filePrototypeAction({ prototypeSlug, projectSlug }), [], null, onPrototype(prototypeSlug, (prototype) => ({ ...prototype, projectSlug }))),
    [background],
  );

  const updatePrototype = useCallback<StudioContextValue["updatePrototype"]>(
    (input, keys, message = "Saved") =>
      background(() => updatePrototypeAction(input), keys, message, onPrototype(input.slug, (prototype) => ({
        ...prototype,
        ...(input.name !== undefined ? { name: input.name.trim() || prototype.name } : {}),
        ...(input.teamSlug !== undefined ? { teamSlug: input.teamSlug } : {}),
        ...(input.projectSlug !== undefined ? { projectSlug: input.projectSlug } : {}),
        ...(input.figmaUrl !== undefined ? { figmaUrl: input.figmaUrl.trim() || undefined } : {}),
        ...(input.notionUrl !== undefined ? { notionUrl: input.notionUrl.trim() || undefined } : {}),
        ...(input.archived !== undefined ? { archived: input.archived } : {}),
      }))),
    [background],
  );

  const renameVersion = useCallback<StudioContextValue["renameVersion"]>(
    (input, keys, message = "Saved") =>
      background(() => renameVersionAction(input), keys, message, onVersion(input.slug, input.versionId, (version) => ({ ...version, version: input.label.trim() }))),
    [background],
  );

  const setReadyForDev = useCallback<StudioContextValue["setReadyForDev"]>(
    (input, keys, message = "Saved") =>
      background(() => setReadyForDevAction(input), keys, message, onVersion(input.slug, input.versionId, (version) => ({
        ...version,
        readyForDev: input.ready ? { by: input.by.trim() || "Someone", at: new Date().toISOString() } : undefined,
      }))),
    [background],
  );

  const deleteVersion = useCallback<StudioContextValue["deleteVersion"]>(
    async (input, message = "Deleted") => {
      const result = await deleteVersionAction(input);
      if (!result.ok) return result.error;
      after();
      notify(message);
      return null;
    },
    [after, notify],
  );

  const deletePrototype = useCallback<StudioContextValue["deletePrototype"]>(
    async (input, message = "Deleted") => {
      const result = await deletePrototypeAction(input);
      if (!result.ok) return result.error;
      after();
      notify(message);
      return null;
    },
    [after, notify],
  );

  const isSaving = useCallback(
    (key: string) =>
      inFlight.includes(key) ||
      // Until the new snapshot arrives (or the refresh ends without one).
      (pending && settling?.before === snapshot && settling.keys.includes(key)),
    [inFlight, settling, pending, snapshot],
  );

  const dismissError = useCallback(() => setError(null), []);

  const markOpened = useCallback<StudioContextValue["markOpened"]>((prototypeSlug) => {
    setOpened((current) =>
      current[prototypeSlug] === today() ? current : { ...current, [prototypeSlug]: today() },
    );
  }, []);

  // The snapshot, with any save that hasn't come back from the server yet already in it.
  const prototypes = useMemo(
    () => patches.filter((patch) => !patch.done || patch.done === snapshot).reduce((list, patch) => patch.change(list), snapshot.prototypes),
    [patches, snapshot],
  );

  // Somebody else's change: a tab that is open asks now and then whether the registry has moved on, and if it has,
  // fetches the new snapshot behind what is on screen and says what came in. Not while a save of its own is going,
  // which brings the new snapshot anyway.
  const busy = useRef(false);
  useEffect(() => {
    busy.current = inFlight.length > 0 || pending;
  }, [inFlight, pending]);
  const behind = useRef<RegistrySnapshot | null>(null);
  const watching = snapshot.stamp !== "";
  useEffect(() => {
    if (!watching) return;
    let asking = false;
    let asked = "";
    const check = async () => {
      if (asking || busy.current || document.visibilityState !== "visible") return;
      asking = true;
      const result = await registryStamp().catch(() => null);
      asking = false;
      if (!result?.ok || busy.current) return;
      // Asked for once: if the refresh brings an older copy, the same stamp doesn't send it round again.
      if (result.value === shown.current.stamp || result.value === asked) return;
      asked = result.value;
      behind.current = shown.current;
      startBackgroundTransition(() => router.refresh());
    };
    const every = window.setInterval(check, CHECK_EVERY_MS);
    const onShow = () => void check();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      window.clearInterval(every);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, [watching, router]);
  useEffect(() => {
    const before = behind.current;
    if (!before || before === snapshot) return;
    behind.current = null;
    const { message, slug } = whatChanged(before.prototypes, snapshot.prototypes);
    notify(message, false, slug ? { label: "Open", onPress: () => router.push(`/prototypes/${slug}`) } : undefined);
  }, [snapshot, notify, router]);

  const data = useMemo<StudioData>(
    () => ({
      teams: snapshot.teams.map((team) => summariseTeam(team, prototypes)),
      projects: snapshot.projects,
      prototypes,
      repoUrl: snapshot.repoUrl,
    }),
    [snapshot, prototypes],
  );
  const status = useMemo<StudioStatus>(() => ({ isSaving, saving: saving || pending, error }), [isSaving, saving, pending, error]);
  const actions = useMemo<StudioActions>(
    () => ({ addTeam, addProject, filePrototype, updatePrototype, renameVersion, setReadyForDev, deleteVersion, deletePrototype, notify, markOpened, dismissError }),
    [addTeam, addProject, filePrototype, updatePrototype, renameVersion, setReadyForDev, deleteVersion, deletePrototype, notify, markOpened, dismissError],
  );

  return (
    <ActionsContext.Provider value={actions}>
      <DataContext.Provider value={data}>
        <OpenedContext.Provider value={opened}>
          <StatusContext.Provider value={status}>{children}</StatusContext.Provider>
        </OpenedContext.Provider>
      </DataContext.Provider>
      <Toast
        state={toast.state}
        onDone={toast.done}
        onClose={toast.leave}
        error={toastError}
        action={toastAction && { label: toastAction.label, onPress: () => (toast.leave(), toastAction.onPress()) }}
      >
        {toastText}
      </Toast>
    </ActionsContext.Provider>
  );
}

function need<T>(value: T | null): T {
  if (value === null) throw new Error("This must be used inside StudioProvider");
  return value;
}

/** The registry: teams, projects, prototypes. */
export const useStudioData = () => need(useContext(DataContext));
/** When each prototype was opened, in this browser. */
export const useOpened = () => need(useContext(OpenedContext));
/** Which saves are going, and the last one that failed. */
export const useStudioStatus = () => need(useContext(StatusContext));
/** What can be done: saves, toasts. These never change, so reading them never redraws anything. */
export const useStudioActions = () => need(useContext(ActionsContext));
