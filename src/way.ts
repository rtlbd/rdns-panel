// The way through the panel: which page is shown, where it was opened from, and
// what it looked like. Each entry of the browser's history has an ID, so that a
// page is as it was left when somebody comes back to it.
//
// An open sheet has an entry of its own, above that of its page. The back button
// of a phone then closes the sheet instead of leaving the page.

import { useCallback, useEffect, useReducer, useSyncExternalStore, type RefObject } from "react";

export interface Place {
  id: string;
  /** Such as "#/tenants?code=ab12" */
  hash: string;
  /** The page before it. None if the panel was opened here. */
  from?: string | undefined;
  /** Chosen from the navigation, rather than by a link in a page */
  isChosen?: boolean | undefined;
}
interface Entry extends Omit<Place, "hash"> {
  isSheet?: boolean;
}

const HOME = "#/";
const readEntry = () => window.history.state as Entry | null;
const readHash = () => window.location.hash || HOME;

let number = 0;
const newId = () => `${Date.now()}-${(number += 1)}`;
/** By the ID of an entry. It ends with the tab. */
const kept = new Map<string, Map<string, unknown>>();
const listeners = new Set<() => void>();

const write = (how: "pushState" | "replaceState", entry: Entry, hash: string) =>
  // The whole address, since a relative one may have another base.
  window.history[how](entry, "", window.location.href.replace(/#.*$/, "") + hash);

let here: Place = { id: "", hash: HOME };
let isInSheet = false;

export function recall<T>(key: string): T | undefined {
  return kept.get(here.id)?.get(key) as T | undefined;
}
export function keep(key: string, value: unknown, id = here.id) {
  if (!kept.has(id)) kept.set(id, new Map());
  kept.get(id)!.set(key, value);
}

function arrive(place: Place) {
  if (place.id !== here.id) keep("scroll", window.scrollY);
  here = place;
  for (const changed of listeners) changed();
}

/** Opens a page. */
export function go(hash: string, isChosen = false) {
  if (isLeaving) {
    afterwards = () => go(hash, isChosen);
  } else if (hash === here.hash) {
    if (sheets.length > 0) sheets.at(-1)!();
    else window.scrollTo({ top: 0, behavior: "smooth" });
  } else if (isChosen && here.from === hash && !isInSheet) {
    // Otherwise, going back and forth would make a long way back.
    window.history.back();
  } else {
    const entry = { id: newId(), from: here.hash, isChosen };
    write("pushState", entry, hash);
    isInSheet = false;
    arrive({ ...entry, hash });
  }
}

/** The same page, with other words in its address */
export function replace(hash: string) {
  write("replaceState", readEntry()!, hash);
  arrive({ ...here, hash });
}

/** One page up, for a page that has none before it. */
export function up(hash: string) {
  const entry = { id: newId() };
  write("replaceState", entry, hash);
  arrive({ ...entry, hash });
}

/** Those that are open, by what closes them */
const sheets: (() => void)[] = [];
let isLeaving = false;
let afterwards: (() => void) | null = null;
let timer: number | undefined;

/** There is an entry for a sheet as long as one is open. */
function settle() {
  window.clearTimeout(timer);
  // One sheet often takes the place of another.
  timer = window.setTimeout(() => {
    if (isLeaving) return;
    if (sheets.length > 0 && !isInSheet) {
      const { hash, ...entry } = here;
      write("pushState", { ...entry, isSheet: true }, hash);
      isInSheet = true;
    } else if (sheets.length === 0 && isInSheet) {
      isLeaving = true;
      window.history.back();
    }
  }, 50);
}

function onReturn() {
  let entry = readEntry();
  if (!entry) {
    // Somebody typed an address, or it was changed from outside.
    entry = { id: newId(), from: here.hash };
    write("replaceState", entry, readHash());
  }
  const wasInSheet = isInSheet;
  isInSheet = entry.isSheet ?? false;
  if (entry.id !== here.id || readHash() !== here.hash) {
    const { isSheet, ...place } = entry;
    arrive({ ...place, hash: readHash() });
  } else if (wasInSheet && !isInSheet && !isLeaving) {
    sheets.at(-1)?.();
  }
  isLeaving = false;
  settle();
  const next = afterwards;
  afterwards = null;
  next?.();
}

function onClick(event: MouseEvent) {
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(link.getAttribute("href")!, link.closest("nav, header") !== null);
}

/** Before the first page is drawn */
export function start() {
  const { isSheet, ...entry } = readEntry() ?? { id: newId() };
  // Sheets don't open again when the page is loaded again.
  write("replaceState", entry, readHash());
  here = { ...entry, hash: readHash() };
  window.history.scrollRestoration = "manual";
  window.addEventListener("popstate", onReturn);
  document.addEventListener("click", onClick);
}

export function useHere(): Place {
  return useSyncExternalStore((changed) => (listeners.add(changed), () => void listeners.delete(changed)), () => here);
}

/** Like `useState`, but still there when somebody comes back to the page. */
export function useKept<T>(key: string, first: T): [T, (value: T) => void] {
  const { id } = useHere();
  const [, draw] = useReducer((round: number) => round + 1, 0);
  const all = kept.get(id);
  const set = useCallback((value: T) => (keep(key, value, id), draw()), [key, id]);
  return [all?.has(key) ? (all.get(key) as T) : first, set];
}

/** Shows a dialog that the back button closes. With `isPlace`, the address already stands for it. */
export function useSheet(dialog: RefObject<HTMLDialogElement | null>, isPlace = false) {
  useEffect(() => {
    const { current } = dialog;
    if (!current!.open) current!.showModal();
    if (isPlace && here.from) return;
    const close = () => current!.close();
    sheets.push(close);
    settle();
    return () => {
      sheets.splice(sheets.indexOf(close), 1);
      settle();
    };
  }, []);
}

/** A new page starts at the top, and one that was seen before where it was left. */
export function useScroll() {
  const { id } = useHere();
  useEffect(() => {
    const top = recall<number>("scroll") ?? 0;
    window.scrollTo(0, top);
    if (top === 0) return;
    // The page is still short while its data is on the way.
    const until = Date.now() + 3000;
    let frame = 0;
    const again = () => {
      if (Math.abs(window.scrollY - top) < 2 || Date.now() > until) return;
      window.scrollTo(0, top);
      frame = window.requestAnimationFrame(again);
    };
    again();
    const stop = () => window.cancelAnimationFrame(frame);
    const events = ["wheel", "touchstart", "pointerdown", "keydown"];
    for (const event of events) window.addEventListener(event, stop, { passive: true });
    return () => {
      stop();
      for (const event of events) window.removeEventListener(event, stop);
    };
  }, [id]);
}
