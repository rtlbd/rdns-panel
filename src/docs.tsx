// How to use the server, and its API, which can be tried right here.

import { Fragment, useState } from "react";
import { GUIDE, README, type Topic } from "./guide";
import { Icon } from "./icons";
import { t } from "./lang";
import { Problem, say, Sheet, Tabs, Text, useWork } from "./parts";
import { API, curl, fill, PARTS, withQuery, type Request } from "./reference";
import { allServers, ApiError, nameOf, send, useServer } from "./server";
import { useKept } from "./way";

/** `code` in a text */
const Rich = ({ children }: { children: string }) =>
  children.split("`").map((part, index) => (index % 2 ? <code key={index}>{part}</code> : <Fragment key={index}>{part}</Fragment>));

function Code({ children, label }: { children: string; label: string }) {
  const copy = () =>
    navigator.clipboard.writeText(children).then(
      () => say(t("কপি হয়েছে", "Copied")),
      () => say(t("কপি করা যায়নি, লেখাটা ধরে নিজে কপি করুন", "It couldn't be copied, so select the text yourself")),
    );
  return (
    <div className="code-box">
      <pre tabIndex={0} aria-label={label}>{children}</pre>
      <button type="button" className="tool" aria-label={t(`${label} কপি করুন`, `Copy: ${label}`)} onClick={() => void copy()}><Icon name="copy" /></button>
    </div>
  );
}

const has = (text: string, ...all: string[]) => all.join(" ").toLowerCase().includes(text);

export function Docs({ search }: { search: string }) {
  const [tab, setTab] = useKept<"guide" | "api">("tab", new URLSearchParams(search).has("api") ? "api" : "guide");
  const [text, setText] = useKept("text", "");
  const [open, setOpen] = useState<Request | null>(null);
  const wanted = text.trim().toLowerCase();
  const topics = GUIDE.map(([group, all]) => [group, all.filter((one) => has(wanted, group, one.title, ...one.steps, one.code ?? ""))] as const).filter(([, all]) => all.length > 0);
  const requests = API.map(([group, all]) => [group, all.filter((one) => has(wanted, group, one.method, one.path, one.does))] as const).filter(([, all]) => all.length > 0);
  const isEmpty = (tab === "guide" ? topics : requests).length === 0;
  return (
    <>
      <div className="top"><h1>{t("গাইড ও API", "Guide and API")}</h1></div>
      <div className="tools">
        <input className="f" type="search" placeholder={t("কী জানতে চান", "What do you want to know")} aria-label={t("খুঁজুন", "Search")} autoCapitalize="off" value={text} onChange={(event) => setText(event.target.value)} />
        <Tabs label={t("গাইড না API", "Guide or API")} value={tab} options={[["guide", t("গাইড", "Guide")], ["api", "API"]] as const} onChange={setTab} />
      </div>
      {tab === "api" && !wanted && <Key />}
      {isEmpty && <p className="empty">{t("এমন কিছু নেই।", "Nothing found.")}</p>}
      {tab === "guide" ? topics.map(([group, all]) => (
        <section key={group} className="group">
          <h2 className="soft">{group}</h2>
          <ul className="panel list">{all.map((one) => <li key={one.id}><Explained topic={one} isOpen={wanted !== "" && topics.length === 1 && all.length === 1} /></li>)}</ul>
        </section>
      )) : requests.map(([group, all]) => (
        <section key={group} className="group">
          <h2 className="soft">{group}</h2>
          <ul className="panel list">
            {all.map((one) => (
              <li key={`${one.method} ${one.path}`}>
                <button className="row request" onClick={() => setOpen(one)}>
                  <span className={`method ${one.method.toLowerCase()}`}>{one.method}</span>
                  <span className="text"><b className="path"><Path>{one.path}</Path></b><small><Rich>{one.does}</Rich></small></span>
                  <Icon name="go" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="note">{t("বাকি সব আছে ", "Everything else is in the ")}<a className="more-at" href={`${README}readme`} target="_blank" rel="noreferrer">{t("routedns-rs-এর README-তে", "README of routedns-rs")}</a>{t(" (ইংরেজি)।", ".")}</p>
      {open && <Try key={`${open.method} ${open.path}`} request={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Long paths break after a slash. */
const Path = ({ children }: { children: string }) => children.split("/").map((part, index) => <Fragment key={index}>{index > 0 && <>/<wbr /></>}{part}</Fragment>);

function Explained({ topic, isOpen: isOnly }: { topic: Topic; isOpen: boolean }) {
  const [wasOpen, setOpen] = useKept(`topic ${topic.id}`, false);
  const isOpen = isOnly || wasOpen;
  const { icon, title, steps, code, page, more } = topic;
  return (
    <details className="topic" open={isOpen} onToggle={(event) => event.currentTarget.open !== isOpen && setOpen(event.currentTarget.open)}>
      <summary className="row"><Text icon={icon} title={title} note="" /><Icon name="down" /></summary>
      <div className="stack">
        <ol className="told">{steps.map((step) => <li key={step}>{step}</li>)}</ol>
        {code && <Code label={title}>{code}</Code>}
        <p className="ways">
          {page && <a className="btn" href={`#/${page[0]}`}>{t(`${page[1]} খুলুন`, `Open ${page[1]}`)}</a>}
          <a className="more-at" href={README + more} target="_blank" rel="noreferrer">{t("পুরোটা পড়ুন (ইংরেজি)", "Read all of it")}</a>
        </p>
      </div>
    </details>
  );
}

function Key() {
  const { url } = useServer();
  return (
    <details className="topic api-key panel">
      <summary className="row"><Text icon="key" title={t("নিজের প্রোগ্রাম থেকে ব্যবহার", "Use it from your own program")} note={t("ঠিকানা, আর key কোথায় পাবেন", "The address, and where the key is")} /><Icon name="down" /></summary>
      <div className="stack">
        <ol className="told">
          <li>{t("Key বানান, আর সার্ভারের কনফিগের admin listener-এ দিন। দুই সার্ভারের সেটআপে সেটা আগে থেকেই .env-এর ADMIN_KEY।", "Make a key, and put it into the admin listener of the configuration. With the setup for two servers, it is ADMIN_KEY in .env already.")}</li>
          <li>{t("read-key দিয়ে শুধু দেখা যায়, কিছু বদলানো যায় না।", "With read-key, a program can see everything but change nothing.")}</li>
          <li>{t("প্রতিটা request-এ key যায় X-API-Key হেডারে।", "Each request has the key in the header X-API-Key.")}</li>
        </ol>
        <Code label={t("কনফিগ", "Configuration")}>{'openssl rand -hex 32\n\n[listeners.admin]\napi = { key = "${ADMIN_KEY}", read-key = "${READ_KEY}" }'}</Code>
        <Code label={t("উদাহরণ", "Example")}>{curl(url, { method: "GET", path: "status", does: "" }, "status", "")}</Code>
        <p className="note">{t("Key যার কাছে আছে, সে সব কাস্টমারকে বের করে দিতে পারে। তাই ওয়েব পাতা বা অ্যাপের ভেতরে রাখবেন না। allowed-net দিয়ে নিজের IP ছাড়া বাকি সব আটকে দিন।", "Whoever has the key can lock out all customers. So don't put it into a web page or an app, and use allowed-net to only let your own addresses in.")}</p>
      </div>
    </details>
  );
}

interface Answer {
  text: string;
  isWrong: boolean;
  took: number;
}

/** Longer answers would make the page slow. */
const LONGEST = 20_000;

function Try({ request, onClose }: { request: Request; onClose: () => void }) {
  const { method, path, does, query = {}, body, isEndless } = request;
  const { url } = useServer();
  const parts = [...path.matchAll(/:(\w+)/g)].map(([, part]) => part!);
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...Object.fromEntries(parts.map((part) => [part, PARTS[part] ?? ""])), ...query }));
  const [json, setJson] = useState(body ? JSON.stringify(body, null, 2) : "");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [isSure, setSure] = useState(false);
  const { error, isBusy, run } = useWork();
  const isChange = method !== "GET";
  const full = withQuery(fill(path, values), Object.fromEntries(Object.keys(query).map((key) => [key, values[key] ?? ""])));
  const compact = () => {
    try {
      return JSON.stringify(JSON.parse(json));
    } catch {
      return json.trim();
    }
  };
  const change = (key: string, value: string) => {
    setValues({ ...values, [key]: value });
    setSure(false);
  };
  const start = () => run(async () => {
    if (parts.some((part) => !values[part]!.trim())) throw new Error(t("উপরের সব ঘর পূরণ করুন।", "Fill in all fields above."));
    let sent: object | undefined;
    if (body) {
      try {
        sent = JSON.parse(json) as object;
      } catch {
        throw new Error(t("Body-টা সঠিক JSON নয়।", "The body isn't valid JSON."));
      }
    }
    if (isChange && !isSure) return setSure(true);
    setSure(false);
    setAnswer(null);
    const at = allServers().find((server) => server.url === url)!;
    const began = performance.now();
    const took = () => Math.round(performance.now() - began);
    try {
      const got = JSON.stringify(await send<unknown>(method, full, sent, at), null, 2) ?? "";
      setAnswer({ text: got.length > LONGEST ? `${got.slice(0, LONGEST)}\n…` : got, isWrong: false, took: took() });
    } catch (problem) {
      if (!(problem instanceof ApiError)) throw problem;
      setAnswer({ text: `${problem.status} ${problem.code || problem.message}`, isWrong: true, took: took() });
    }
  });
  const field = (key: string, isNeeded: boolean) => (
    <label key={key}>
      <span>{key}{!isNeeded && <small className="soft"> {t("(ঐচ্ছিক)", "(optional)")}</small>}</span>
      <input className="f" value={values[key]} onChange={(event) => change(key, event.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} />
    </label>
  );
  const fields = Object.keys(query);
  return (
    <Sheet over={method} title={`/api/v1/${path}`} onClose={onClose}>
      <div className="stack">
        <p><Rich>{does}</Rich></p>
        {parts.map((part) => field(part, true))}
        {fields.length > 0 && <div className={fields.length > 1 ? "pair" : ""}>{fields.map((key) => field(key, false))}</div>}
        {body && (
          <label>
            Body (JSON)
            <textarea className="f" rows={json.split("\n").length} value={json} onChange={(event) => (setJson(event.target.value), setSure(false))} autoCapitalize="off" spellCheck={false} />
          </label>
        )}
        <Code label="curl">{curl(url, request, full, body ? compact() : "")}</Code>
        <Problem error={error} />
        {answer && (
          <div className="answer" role="status">
            <p className={answer.isWrong ? "bad" : "soft"}>{answer.isWrong ? t("সার্ভার না বলেছে", "The server refused") : t("উত্তর", "Answer")}, {answer.took} ms</p>
            <Code label={t("উত্তর", "Answer")}>{answer.text}</Code>
          </div>
        )}
        {isEndless && <p className="note">{t("এটা থামে না, তাই এখানে চালানো যায় না। Query পাতায় লাইভ দেখা যায়।", "This one doesn't end, so it can't run here. The page Queries shows the same live.")}</p>}
      </div>
      {!isEndless && (
        <div className="foot">
          {isSure && <p className="why">{t(`${nameOf(url)} সার্ভারে সত্যিই বদল হবে।`, `This really changes the server ${nameOf(url)}.`)}</p>}
          <div className="acts">
            {isSure && <button className="btn" onClick={() => setSure(false)}>{t("থাক", "Cancel")}</button>}
            <button className={isSure ? "btn sure" : "btn go"} disabled={isBusy} onClick={() => void start()}>
              {isBusy ? t("চলছে…", "Running…") : isSure ? t("হ্যাঁ, চালান", "Yes, run it") : t(`${nameOf(url)}-এ চালান`, `Run on ${nameOf(url)}`)}
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
