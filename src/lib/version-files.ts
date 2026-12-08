"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

/** A working copy's segment (`WORKING_SEGMENT` in local-prototypes.ts, which is server-only). */
const WORKING_SEGMENT = "v0-0";

/**
 * The files a version keeps beside its page (`studio.json`, `edits.json`), read once for the whole page however many parts
 * of it ask: the controls, the flow, the variants and the review menu all read the same few files.
 *
 * A pushed version never changes, so what was read is kept. A working copy (v0.0) changes as its agent writes: one stream
 * per prototype (`/api/controls`) says when, and what is watched is read again then; and nobody is left looking at it, what
 * was read of it is forgotten, so opening it again reads it fresh.
 */

type Entry = { text: string | null };

const files = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
const reading = new Set<string>();
/** Asked for again while a read was going, which may have started before the change: read once more when it lands. */
const stale = new Set<string>();

function read(address: string) {
  if (reading.has(address)) return void stale.add(address);
  reading.add(address);
  void fetch(address)
    .then((response) => (response.ok ? response.text() : null))
    .catch(() => null)
    .then((text) => {
      reading.delete(address);
      // Only a change is news: what is drawn from it stays as it is otherwise.
      if (files.get(address)?.text !== text) {
        files.set(address, { text });
        listeners.get(address)?.forEach((listener) => listener());
      }
      if (stale.delete(address)) read(address);
    });
}

function subscribe(address: string, listener: () => void) {
  const set = listeners.get(address) ?? new Set();
  listeners.set(address, set);
  set.add(listener);
  if (!files.has(address)) read(address);
  return () => {
    set.delete(listener);
    if (set.size) return;
    listeners.delete(address);
    if (address.includes(`/${WORKING_SEGMENT}/`)) files.delete(address);
  };
}

const streams = new Map<string, { source: EventSource; watched: Map<string, number> }>();

/** Reads `address` again whenever the working copy's studio.json changes, on one stream per prototype however many files and parts watch it. */
function watch(slug: string, address: string) {
  let stream = streams.get(slug);
  if (!stream) {
    const source = new EventSource(`/api/controls?slug=${encodeURIComponent(slug)}`);
    const made = { source, watched: new Map<string, number>() };
    let opened = false;
    source.onmessage = () => made.watched.forEach((_, one) => read(one));
    // A stream that comes back after a gap may have missed a change. Where the studio can't watch (a page not on this machine) it is refused and closes.
    source.onopen = () => {
      if (opened) made.watched.forEach((_, one) => read(one));
      opened = true;
    };
    streams.set(slug, made);
    stream = made;
  }
  const { watched, source } = stream;
  watched.set(address, (watched.get(address) ?? 0) + 1);
  return () => {
    const left = (watched.get(address) ?? 1) - 1;
    if (left) return void watched.set(address, left);
    watched.delete(address);
    if (watched.size) return;
    source.close();
    streams.delete(slug);
  };
}

/**
 * The text of one of a version's own files: undefined while it is being read, null when the version has none. `base` is the
 * version's address (`/p/slug/v0-2`); `liveSlug`, for a working copy running here, keeps it up to date as it is written.
 */
export function useVersionFile(base: string | undefined, name: string, liveSlug?: string) {
  const address = base ? `${base.replace(/\/$/, "")}/${name}` : "";
  const listen = useCallback((listener: () => void) => (address ? subscribe(address, listener) : () => {}), [address]);
  const entry = useSyncExternalStore(listen, () => (address ? files.get(address) : undefined), () => undefined);
  useEffect(() => (address && liveSlug ? watch(liveSlug, address) : undefined), [address, liveSlug]);
  return entry?.text;
}
