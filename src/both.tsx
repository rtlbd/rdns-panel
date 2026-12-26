// What has to be the same on every server: changes go to all of them at once.

import { useState, useSyncExternalStore } from "react";
import { useEach, type Answer } from "./api";
import { count } from "./format";
import { Icon } from "./icons";
import { t } from "./lang";
import { Entry } from "./login";
import { Go, Problem, say, Sheet, Text, useWork } from "./parts";
import { allServers, ApiError, brief, Ended, message, nameOf, reach, switchTo, type Server } from "./server";

type Work = (to: Server) => Promise<unknown>;

/** The first letter is small, for the middle of a sentence. */
export const everyServer = (number: number) => (number === 2 ? t("দুই সার্ভারেই", "on both servers") : t(`${count(number)} সার্ভারেই`, `on all ${count(number)} servers`));
const names = (servers: Server[]) => servers.map(({ url }) => nameOf(url)).join(", ");

/** Such as "[bans] isn't configured". Then there is nothing to change. */
const isMissing = (problem: unknown) => problem instanceof ApiError && /isn't configured|^no group/.test(problem.code);

/** To delete what may be gone already */
export const orGone = (work: Promise<unknown>) =>
  work.catch((problem: unknown) => {
    if (!(problem instanceof ApiError) || problem.status !== 404) throw problem;
  });

interface Result {
  server: Server;
  problem: unknown;
}
interface Change {
  /** What has happened then */
  text: string;
  work: Work;
  undo?: Work;
  /** The page doesn't show if it is missing somewhere. */
  isUnseen?: boolean;
  /** After every try */
  onChange?: () => void;
  /** Otherwise all of them */
  at?: Server[];
}

const attempt = async (server: Server, work: Work): Promise<Result> => {
  try {
    if (!server.token) throw new Ended(t("আগে ঢুকতে হবে।", "Sign in first."));
    if (allServers().length > 1) await reach(server);
    await work(server);
    return { server, problem: null };
  } catch (problem) {
    return { server, problem };
  }
};

/** Fails if it works nowhere. If it only works on some, a sheet says where it doesn't. */
export async function everywhere(change: Change) {
  const { work, undo, onChange, at = allServers() } = change;
  const all = await Promise.all(at.map((server) => attempt(server, work)));
  const results = all.filter(({ problem }) => !isMissing(problem));
  if (results.length === 0) throw all[0]!.problem;
  const failed = results.filter(({ problem }) => problem);
  if (failed.length === results.length) {
    const texts = new Set(failed.map(({ problem }) => message(problem)));
    throw texts.size === 1 ? failed[0]!.problem : new Error(failed.map(({ server, problem }) => `${nameOf(server.url)}: ${brief(problem)}`).join(" "));
  }
  onChange?.();
  if (failed.length > 0) return tell({ change, results });
  done(change, results.map(({ server }) => server), undo);
}

function done({ text, onChange }: Change, at: Server[], undo?: Work) {
  const back = undo && (() => Promise.all(at.map((server) => undo(server))).finally(onChange));
  say(at.length > 1 ? `${text}, ${everyServer(at.length)}` : text, back);
}

interface Half {
  change: Change;
  results: Result[];
}
let half: Half | null = null;
const watching = new Set<() => void>();
function tell(what: Half | null) {
  half = what;
  watching.forEach((changed) => changed());
}
export const halfDone = () => half;
const subscribe = (changed: () => void) => {
  watching.add(changed);
  return () => void watching.delete(changed);
};

/** For the next one who signs in */
export const forgetHalf = () => tell(null);

/** What only worked on some servers */
export function HalfDone() {
  const now = useSyncExternalStore(subscribe, halfDone);
  const [busy, setBusy] = useState<string | null>(null);
  const [entering, setEntering] = useState<string | null>(null);
  if (!now) return null;
  const { change, results } = now;
  const again = async (url: string) => {
    setBusy(url);
    const server = allServers().find((one) => one.url === url)!;
    const result = await attempt(server, change.work);
    setBusy(null);
    const next = results.map((one) => (one.server.url === url ? result : one));
    if (!result.problem) change.onChange?.();
    if (next.some(({ problem }) => problem)) return tell({ change, results: next });
    tell(null);
    done(change, next.map(({ server }) => server), change.undo);
  };
  return (
    <Sheet over={change.text} title={t("সব সার্ভারে হয়নি", "It didn't work on all servers")} onClose={() => tell(null)}>
      <ul className="steps where-done">
        {results.map(({ server, problem }) => (
          <li key={server.url} className={problem ? "wrong" : "good"}>
            <Icon name={problem ? "close" : "yes"} />
            <span className="text"><b>{nameOf(server.url)}</b><small>{problem ? brief(problem) : t("হয়েছে", "Done")}</small></span>
            {problem instanceof Ended ? <button className="btn go" onClick={() => setEntering(server.url)}>{t("ঢুকুন", "Sign in")}</button>
              : problem ? <button className="btn go" disabled={busy !== null} onClick={() => void again(server.url)}>{busy === server.url ? t("হচ্ছে…", "Working…") : t("আবার চেষ্টা", "Try again")}</button> : null}
          </li>
        ))}
      </ul>
      {!change.isUnseen && <p className="note">{t("পরেও করা যাবে। সার্ভারটা ফিরলে এই পাতায় অমিল দেখাবে, সেখান থেকে মেলাতে পারবেন।", "This can wait. When the server is back, this page shows the difference, and you can settle it there.")}</p>}
      {entering && <Entry url={entering} onClose={() => setEntering(null)} onDone={() => (setEntering(null), void again(entering))} />}
    </Sheet>
  );
}

/** Says where a change will happen, if there are several servers. */
export const Where = ({ at }: { at: Server[] }) => at.length > 1 && <p className="at"><Icon name="server" /><span>{t(<><b>{everyServer(at.length)}</b> হবে: {names(at)}</>, <>This happens <b>{everyServer(at.length)}</b>: {names(at)}</>)}</span></p>;

/** Servers that a page of all servers can't show */
export function Unseen({ answers }: { answers: Answer<unknown>[] }) {
  const [entering, setEntering] = useState<string | null>(null);
  const lost = answers.filter(({ error }) => error);
  // If it's all of them, then it isn't about one server.
  if (lost.length === 0 || (lost.length === answers.length && answers.length === 1)) return null;
  return (
    <>
      <ul className="warns">
        {lost.map(({ server, brief, isEnded }) => (
          <li key={server.url} className="row">
            <Text icon="alert" title={isEnded ? t(`${nameOf(server.url)}-এ ঢোকা নেই`, `Not signed in to ${nameOf(server.url)}`) : `${nameOf(server.url)}: ${brief}`} note={t("এর কিছু এখানে দেখা যাচ্ছে না। এখন কিছু বদলালে পরে মেলাতে হবে।", "Nothing of it is shown here. What you change now has to be settled later.")} />
            {isEnded && <button className="btn" onClick={() => setEntering(server.url)}>{t("ঢুকুন", "Sign in")}</button>}
          </li>
        ))}
      </ul>
      {entering && <Entry url={entering} onClose={() => setEntering(null)} onDone={() => setEntering(null)} />}
    </>
  );
}

/** Leads to the server that has what this one doesn't. */
export const Elsewhere = ({ path }: { path: string }) =>
  useEach(path, 60).here.filter(({ data }) => data).map(({ server: { url } }) => <button key={url} className="btn go" onClick={() => switchTo(url)}>{t(<>{nameOf(url)}-তে দেখুন</>, <>See it on {nameOf(url)}</>)}</button>);

/** Something that isn't the same on all servers */
export interface Difference {
  title: string;
  note?: string;
  /** What `has` has, and `lacks` doesn't */
  has: Server[];
  lacks: Server[];
  add: Work;
  addText: string;
  remove: Work;
  removeText: string;
}

/** On a button, like "দুটোতেই ban" */
export const onAll = (what: string) =>
  allServers().length === 2 ? t(`দুটোতেই ${what}`, `${what} on both`) : t(`সবগুলোতে ${what}`, `${what} on all`);

export const only = (has: Server[]) => t(`শুধু ${names(has)}`, `only on ${names(has)}`);

/** One line that leads to all of them. */
export function Differences({ title, all, onChange }: { title: string; all: Difference[]; onChange: () => void }) {
  const [isOpen, setOpen] = useState(false);
  const { error, isBusy, run } = useWork();
  if (all.length === 0 && !isOpen) return null;
  const settle = (one: Difference, isAdded: boolean) =>
    run(async () => {
      await everywhere({ text: t(`${one.title} এখন সব সার্ভারে এক`, `${one.title} is the same on all servers now`), work: isAdded ? one.add : one.remove, at: isAdded ? one.lacks : one.has, onChange });
      if (all.length === 1) setOpen(false);
    });
  const settleAll = () =>
    run(async () => {
      for (const one of all) for (const server of one.lacks) await one.add(server);
      say(t("সব মিলেছে", "Everything is the same now"));
      setOpen(false);
    }).finally(onChange);
  return (
    <>
      {all.length > 0 && (
        <ul className="warns"><li><Go icon="alert" title={title} note={t("দেখে মিলিয়ে নিন", "Have a look and settle it")} onClick={() => setOpen(true)} /></li></ul>
      )}
      {isOpen && (
        <Sheet title={t("সার্ভারে সার্ভারে অমিল", "Differences between servers")} onClose={() => setOpen(false)}>
          <Problem error={error} />
          <ul className="rows differ">
            {all.map((one) => (
              <li key={one.title}>
                <b>{one.title}</b>
                <small>{t(<>{one.note && `${one.note}, `}{only(one.has)}-তে</>, <>{one.note && `${one.note}, `}{only(one.has)}</>)}</small>
                <div className="acts">
                  <button className="btn" disabled={isBusy} onClick={() => void settle(one, false)}>{one.removeText}</button>
                  <button className="btn" disabled={isBusy} onClick={() => void settle(one, true)}>{one.addText}</button>
                </div>
              </li>
            ))}
            {all.length === 0 && <li className="empty">{t("সব এক আছে।", "Everything is the same.")}</li>}
          </ul>
          {all.length > 1 && <div className="foot"><div className="acts"><button className="btn go" disabled={isBusy} onClick={() => void settleAll()}>{isBusy ? t("হচ্ছে…", "Working…") : t(`${count(all.length)}টাই সব সার্ভারে রাখুন`, `Keep all ${count(all.length)} on all servers`)}</button></div></div>}
        </Sheet>
      )}
    </>
  );
}
