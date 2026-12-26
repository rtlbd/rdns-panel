import { useEffect, useState } from "react";
import { Problem, Sheet, useWork } from "./parts";
import { ApiError, find, forget, hostOf, signIn, type Server } from "./server";
import { hasPasskeys, signInWithPasskey } from "./webauthn";

type Step = "address" | "login" | "setup";

/** `others` are servers that can be shown without signing in here. */
export function Login({ address, problem, others, onSwitch }: { address: string; problem: string | null; others: Server[]; onSwitch: (url: string) => void }) {
  return (
    <section className="login">
      <div className="stack">
        <div>
          <h1>rdns-panel</h1>
          <p className="soft">শুধু এডমিনের জন্য</p>
        </div>
        <Steps address={address} problem={problem} />
        {others.map(({ url }) => <button key={url} className="btn" onClick={() => onSwitch(url)}>{hostOf(url)} দেখুন</button>)}
      </div>
    </section>
  );
}

/** Signs in to one more server, while another one is shown. */
export function Entry({ url = "", onClose, onDone }: { url?: string; onClose: () => void; onDone: () => void }) {
  return (
    <Sheet title={url ? "আবার ঢুকুন" : "সার্ভার যোগ করুন"} onClose={onClose}>
      <div className="stack">
        {!url && <p className="soft">প্রতিটা সার্ভারের একাউন্ট আলাদা। যোগ করলে suspend, ban আর BD ডোমেইন একবারেই সব সার্ভারে হবে।</p>}
        <Steps address={url} problem={null} onDone={onDone} />
        {url && <button className="btn kill" onClick={() => (forget(url), onClose())}>প্যানেল থেকে সরান</button>}
      </div>
    </Sheet>
  );
}

function Steps({ address, problem, onDone }: { address: string; problem: string | null; onDone?: () => void }) {
  const [url, setUrl] = useState(address);
  const [step, setStep] = useState<Step>(url ? "login" : "address");
  const { error, isBusy, run, submit } = useWork();
  const connect = async (address: string) => {
    const found = await find(address);
    setUrl(found.url);
    setStep(found.hasAccount ? "login" : "setup");
  };
  useEffect(() => {
    // The account may not exist yet, or the server may be gone.
    if (url) void run(() => connect(url));
  }, []);
  return (
    <>
      <Problem error={error ?? problem} />
      {step === "address" ? (
        <form className="stack" onSubmit={submit((field) => connect(field("address")))}>
          <label>
            সার্ভারের ঠিকানা
            <input className="f" name="address" required defaultValue={url} placeholder="dns-api.example.com" autoComplete="url" autoCapitalize="off" inputMode="url" spellCheck={false} />
          </label>
          <button className="btn go" disabled={isBusy}>{isBusy ? "খোঁজা হচ্ছে…" : "এগিয়ে যান"}</button>
        </form>
      ) : (
        <>
          <p className="where">
            <span>{hostOf(url)}</span>
            <button className="link" onClick={() => setStep("address")}>বদলান</button>
          </p>
          {step === "login" ? <Password url={url} onDone={onDone} /> : <Setup url={url} onDone={onDone} />}
          <button className="link" onClick={() => setStep(step === "login" ? "setup" : "login")}>
            {step === "login" ? "পাসওয়ার্ড বা কোড হারিয়েছে?" : "একাউন্ট আগে থেকেই আছে"}
          </button>
        </>
      )}
    </>
  );
}

interface Props {
  url: string;
  onDone: (() => void) | undefined;
}

function Password({ url, onDone }: Props) {
  const [needsCode, setNeedsCode] = useState(false);
  const [keep, setKeep] = useState(false);
  const { error, isBusy, run, submit } = useWork();
  const enter = submit(async (field) => {
    const code = field("code");
    const body = { name: field("name"), password: field("password"), keep, ...(code && { code }) };
    try {
      await signIn(url, "login", body, keep);
      onDone?.();
    } catch (problem) {
      if (!(problem instanceof ApiError) || problem.code !== "code needed") throw problem;
      setNeedsCode(true);
    }
  });
  return (
    <form className="stack" onSubmit={enter}>
      <Problem error={error} />
      <label>
        নাম
        <input className="f" name="name" required autoComplete="username" autoCapitalize="off" spellCheck={false} />
      </label>
      <label>
        পাসওয়ার্ড
        <input className="f" name="password" type="password" required autoComplete="current-password" />
      </label>
      {needsCode && (
        <label>
          অ্যাপের 6 সংখ্যার কোড
          <input className="f code" name="code" required autoFocus autoComplete="one-time-code" inputMode="numeric" />
        </label>
      )}
      <label className="keep">
        <input type="checkbox" checked={keep} onChange={(event) => setKeep(event.target.checked)} />
        এই ডিভাইসে 30 দিন মনে রাখুন
      </label>
      <button className="btn go" disabled={isBusy}>{isBusy ? "ঢুকছে…" : "ঢুকুন"}</button>
      {hasPasskeys && (
        <button type="button" className="btn" disabled={isBusy} onClick={() => void run(() => signInWithPasskey(url, keep).then(onDone))}>Passkey দিয়ে ঢুকুন</button>
      )}
    </form>
  );
}

function Setup({ url, onDone }: Props) {
  const { error, isBusy, submit } = useWork();
  const create = submit(async (field) => {
    if (field("password") !== field("again")) throw new Error("দুইবার একই পাসওয়ার্ড লেখা হয়নি।");
    const body = { setup_code: field("setup"), name: field("name"), password: field("password") };
    await signIn(url, "login/setup", body, false);
    onDone?.();
  });
  return (
    <form className="stack" onSubmit={create}>
      <h2>একাউন্ট বানান</h2>
      <p className="soft"><small>প্রথমবার setup code থাকে routedns-rs-এর log-এ। পরে নতুন কোড লাগলে সার্ভারে চালান:</small></p>
      <code className="lu"><span>routedns-rs</span><span>--reset-panel config.toml</span></code>
      <p className="soft"><small>একাউন্ট আগে থেকে থাকলে সেটা passkey-সহ মুছে নতুনটা বসবে।</small></p>
      <Problem error={error} />
      <label>
        Setup code
        <input className="f code" name="setup" required placeholder="ABCD-EFGH-IJKL-MNOP" autoComplete="off" spellCheck={false} />
      </label>
      <label>
        নাম
        <input className="f" name="name" required maxLength={64} autoComplete="username" autoCapitalize="off" spellCheck={false} />
      </label>
      <label>
        নতুন পাসওয়ার্ড
        <input className="f" name="password" type="password" required minLength={12} autoComplete="new-password" />
        <small className="soft">অন্তত 12 অক্ষর</small>
      </label>
      <label>
        আবার লিখুন
        <input className="f" name="again" type="password" required autoComplete="new-password" />
      </label>
      <button className="btn go" disabled={isBusy}>{isBusy ? "হচ্ছে…" : "একাউন্ট বানান"}</button>
    </form>
  );
}
