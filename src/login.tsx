import { useEffect, useState } from "react";
import { t } from "./lang";
import { QuickLook } from "./look";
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
          <p className="soft">{t("শুধু এডমিনের জন্য", "Only for the administrator")}</p>
        </div>
        <Steps address={address} problem={problem} />
        {others.map(({ url }) => <button key={url} className="btn" onClick={() => onSwitch(url)}>{t(<>{hostOf(url)} দেখুন</>, <>Show {hostOf(url)}</>)}</button>)}
        <QuickLook />
      </div>
    </section>
  );
}

/** Signs in to one more server, while another one is shown. */
export function Entry({ url = "", onClose, onDone }: { url?: string; onClose: () => void; onDone: () => void }) {
  return (
    <Sheet title={url ? t("আবার ঢুকুন", "Sign in again") : t("সার্ভার যোগ করুন", "Add a server")} onClose={onClose}>
      <div className="stack">
        {!url && <p className="soft">{t("প্রতিটা সার্ভারের একাউন্ট আলাদা। যোগ করলে suspend, ban আর BD ডোমেইন একবারেই সব সার্ভারে হবে।", "Each server has its own account. Once it is added, suspending, bans and BD domains go to all servers at once.")}</p>}
        <Steps address={url} problem={null} onDone={onDone} />
        {url && <button className="btn kill" onClick={() => (forget(url), onClose())}>{t("প্যানেল থেকে সরান", "Remove from the panel")}</button>}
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
            {t("সার্ভারের ঠিকানা", "Address of the server")}
            <input className="f" name="address" required defaultValue={url} placeholder="dns-api.example.com" autoComplete="url" autoCapitalize="off" inputMode="url" spellCheck={false} />
          </label>
          <button className="btn go" disabled={isBusy}>{isBusy ? t("খোঁজা হচ্ছে…", "Looking for it…") : t("এগিয়ে যান", "Continue")}</button>
        </form>
      ) : (
        <>
          <p className="where">
            <span>{hostOf(url)}</span>
            <button className="link" onClick={() => setStep("address")}>{t("বদলান", "Change")}</button>
          </p>
          {step === "login" ? <Password url={url} onDone={onDone} /> : <Setup url={url} onDone={onDone} />}
          <button className="link" onClick={() => setStep(step === "login" ? "setup" : "login")}>
            {step === "login" ? t("পাসওয়ার্ড বা কোড হারিয়েছে?", "Lost the password or the code?") : t("একাউন্ট আগে থেকেই আছে", "There is an account already")}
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
        {t("নাম", "Name")}
        <input className="f" name="name" required autoComplete="username" autoCapitalize="off" spellCheck={false} />
      </label>
      <label>
        {t("পাসওয়ার্ড", "Password")}
        <input className="f" name="password" type="password" required autoComplete="current-password" />
      </label>
      {needsCode && (
        <label>
          {t("অ্যাপের 6 সংখ্যার কোড", "The 6 digits from the app")}
          <input className="f code" name="code" required autoFocus autoComplete="one-time-code" inputMode="numeric" />
        </label>
      )}
      <label className="keep">
        <input type="checkbox" checked={keep} onChange={(event) => setKeep(event.target.checked)} />
        {t("এই ডিভাইসে 30 দিন মনে রাখুন", "Keep me signed in for 30 days")}
      </label>
      <button className="btn go" disabled={isBusy}>{isBusy ? t("ঢুকছে…", "Signing in…") : t("ঢুকুন", "Sign in")}</button>
      {hasPasskeys && (
        <button type="button" className="btn" disabled={isBusy} onClick={() => void run(() => signInWithPasskey(url, keep).then(onDone))}>{t("Passkey দিয়ে ঢুকুন", "Sign in with a passkey")}</button>
      )}
    </form>
  );
}

function Setup({ url, onDone }: Props) {
  const { error, isBusy, submit } = useWork();
  const create = submit(async (field) => {
    if (field("password") !== field("again")) throw new Error(t("দুইবার একই পাসওয়ার্ড লেখা হয়নি।", "The two passwords aren't the same."));
    const body = { setup_code: field("setup"), name: field("name"), password: field("password") };
    await signIn(url, "login/setup", body, false);
    onDone?.();
  });
  return (
    <form className="stack" onSubmit={create}>
      <h2>{t("একাউন্ট বানান", "Create an account")}</h2>
      <p className="soft"><small>{t("প্রথমবার setup code থাকে routedns-rs-এর log-এ। পরে নতুন কোড লাগলে সার্ভারে চালান:", "The first time, the setup code is in the log of routedns-rs. For a new one, run this on the server:")}</small></p>
      <code className="lu"><span>routedns-rs</span><span>--reset-panel config.toml</span></code>
      <p className="soft"><small>{t("একাউন্ট আগে থেকে থাকলে সেটা passkey-সহ মুছে নতুনটা বসবে।", "If there is an account already, this replaces it, with its passkeys.")}</small></p>
      <Problem error={error} />
      <label>
        Setup code
        <input className="f code" name="setup" required placeholder="ABCD-EFGH-IJKL-MNOP" autoComplete="off" spellCheck={false} />
      </label>
      <label>
        {t("নাম", "Name")}
        <input className="f" name="name" required maxLength={64} autoComplete="username" autoCapitalize="off" spellCheck={false} />
      </label>
      <label>
        {t("নতুন পাসওয়ার্ড", "New password")}
        <input className="f" name="password" type="password" required minLength={12} autoComplete="new-password" />
        <small className="soft">{t("অন্তত 12 অক্ষর", "At least 12 characters")}</small>
      </label>
      <label>
        {t("আবার লিখুন", "Once more")}
        <input className="f" name="again" type="password" required autoComplete="new-password" />
      </label>
      <button className="btn go" disabled={isBusy}>{isBusy ? t("হচ্ছে…", "Working…") : t("একাউন্ট বানান", "Create the account")}</button>
    </form>
  );
}
