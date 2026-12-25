import { useEffect, useState } from "react";
import { Problem, useWork } from "./parts";
import { ApiError, find, lastUrl, signIn } from "./server";
import { hasPasskeys, signInWithPasskey } from "./webauthn";

type Step = "address" | "login" | "setup";

export function Login({ problem }: { problem: string | null }) {
  const [url, setUrl] = useState(lastUrl);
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
    <section className="login">
      <div className="card stack">
        <div>
          <h1>rdns-panel</h1>
          <p className="soft">শুধু এডমিনের জন্য</p>
        </div>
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
              <span>{url.replace(/^https?:\/\//, "")}</span>
              <button className="link" onClick={() => setStep("address")}>বদলান</button>
            </p>
            {step === "login" ? <Password url={url} /> : <Setup url={url} />}
            <button className="link" onClick={() => setStep(step === "login" ? "setup" : "login")}>
              {step === "login" ? "পাসওয়ার্ড বা কোড হারিয়েছে?" : "একাউন্ট আগে থেকেই আছে"}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function Password({ url }: { url: string }) {
  const [needsCode, setNeedsCode] = useState(false);
  const [keep, setKeep] = useState(false);
  const { error, isBusy, run, submit } = useWork();
  const enter = submit(async (field) => {
    const code = field("code");
    const body = { name: field("name"), password: field("password"), keep, ...(code && { code }) };
    try {
      await signIn(url, "login", body, keep);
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
        <button type="button" className="btn" disabled={isBusy} onClick={() => void run(() => signInWithPasskey(url, keep))}>Passkey দিয়ে ঢুকুন</button>
      )}
    </form>
  );
}

function Setup({ url }: { url: string }) {
  const { error, isBusy, submit } = useWork();
  const create = submit(async (field) => {
    if (field("password") !== field("again")) throw new Error("দুইবার একই পাসওয়ার্ড লেখা হয়নি।");
    const body = { setup_code: field("setup"), name: field("name"), password: field("password") };
    await signIn(url, "login/setup", body, false);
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
