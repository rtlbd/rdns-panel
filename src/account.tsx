import { useMemo, useState } from "react";
import { encode as encodeQr } from "uqr";
import { useData, type Account as Data } from "./api";
import { ago, count, day } from "./format";
import { Icon } from "./icons";
import { Go, Problem, say, Sheet, useWork } from "./parts";
import { send, signOut } from "./server";
import { addPasskey, hasPasskeys } from "./webauthn";

type Open = "password" | "totp" | "passkey" | null;

export function Account() {
  const { data, error, reload } = useData<Data>("account", 60);
  const [open, setOpen] = useState<Open>(null);
  const work = useWork();
  if (!data) return <Problem error={error} />;
  const done = (text: string) => {
    setOpen(null);
    say(text);
    reload();
  };
  const remove = async ({ id, name }: Data["passkeys"][number]) => {
    if (await work.run(() => send("DELETE", `account/passkeys/${id}`))) done(`${name} মোছা হয়েছে`);
  };
  const others = data.sessions - 1;
  return (
    <>
      <div className="top">
        <div>
          <h1>একাউন্ট</h1>
          <small className="soft">{data.name}</small>
        </div>
        <button className="btn card-btn" onClick={() => signOut()}><Icon name="out" />বের হোন</button>
      </div>
      <Problem error={error ?? work.error} />
      <div className="halves">
        <section>
          <h2 className="sub">লগিন</h2>
          <ul className="list">
            <li><Go icon="lock" title="পাসওয়ার্ড বদলান" note="বদলালে অন্য সব ডিভাইস বের হয়ে যাবে" onClick={() => setOpen("password")} /></li>
            <li>
              <Go icon="device" title="দুই ধাপের লগিন (2FA)" note="পাসওয়ার্ডের সাথে অ্যাপের কোড লাগবে" onClick={() => setOpen("totp")}>
                <span className={`pill ${data.totp ? "ok" : "off"}`}>{data.totp ? "চালু" : "বন্ধ"}</span>
              </Go>
            </li>
          </ul>
          <h2 className="sub">লগিন করা ডিভাইস</h2>
          <div className="card between">
            <p>{others > 0 ? `এটা ছাড়া আরও ${count(others)}টা` : "শুধু এটাই"}</p>
            {others > 0 && (
              <button className="btn" disabled={work.isBusy} onClick={async () => (await work.run(() => send("DELETE", "account/sessions"))) && done("অন্য সব ডিভাইস বের হয়ে গেছে")}>বাকিগুলো বের করুন</button>
            )}
          </div>
        </section>
        <section>
          <h2 className="sub">Passkey</h2>
          <ul className="list">
            {data.passkeys.map((passkey) => (
              <li key={passkey.id} className="row">
                <i className="ico"><Icon name="key" /></i>
                <span className="text">
                  <b>{passkey.name}</b>
                  <small>{passkey.used_at ? `শেষ ব্যবহার ${ago(passkey.used_at)}` : `${day(passkey.created_at)}-এ যোগ, এখনো ব্যবহার হয়নি`}</small>
                  {passkey.host !== window.location.hostname && <small>শুধু {passkey.host}-এ চলে</small>}
                </span>
                <button className="btn sm" disabled={work.isBusy} aria-label={`${passkey.name} মুছুন`} onClick={() => void remove(passkey)}>মুছুন</button>
              </li>
            ))}
            {hasPasskeys ? (
              <li><Go icon="plus" title="নতুন passkey" note="আঙুলের ছাপ, মুখ বা PIN দিয়ে ঢুকুন, পাসওয়ার্ড ছাড়াই" onClick={() => setOpen("passkey")} /></li>
            ) : (
              <li className="empty">এই ব্রাউজারে passkey চলে না</li>
            )}
          </ul>
        </section>
      </div>
      {open === "password" && <Password name={data.name} onClose={() => setOpen(null)} onDone={done} />}
      {open === "totp" && <Totp account={data} onClose={() => setOpen(null)} onDone={done} />}
      {open === "passkey" && <Passkey account={data} onClose={() => setOpen(null)} onDone={done} />}
    </>
  );
}

interface Props {
  onClose: () => void;
  onDone: (text: string) => void;
}

/** So that a device that someone finds isn't enough to change it. */
const Confirm = () => (
  <label>
    এখনকার পাসওয়ার্ড
    <input className="f" name="password" type="password" required autoComplete="current-password" />
  </label>
);

function Password({ name, onClose, onDone }: Props & { name: string }) {
  const { error, isBusy, submit } = useWork();
  const change = submit(async (field) => {
    if (field("new") !== field("again")) throw new Error("দুইবার একই পাসওয়ার্ড লেখা হয়নি।");
    await send("PUT", "account/password", { password: field("password"), new_password: field("new") });
    onDone("পাসওয়ার্ড বদলেছে");
  });
  return (
    <Sheet title="পাসওয়ার্ড বদলান" onClose={onClose}>
      <form className="stack" onSubmit={change}>
        <input hidden readOnly autoComplete="username" value={name} />
        <Problem error={error} />
        <Confirm />
        <label>
          নতুন পাসওয়ার্ড
          <input className="f" name="new" type="password" required minLength={12} autoComplete="new-password" />
          <small className="soft">অন্তত 12 অক্ষর</small>
        </label>
        <label>
          আবার লিখুন
          <input className="f" name="again" type="password" required autoComplete="new-password" />
        </label>
        <button className="btn go" disabled={isBusy}>বদলান</button>
      </form>
    </Sheet>
  );
}

function base32(bytes: Uint8Array): string {
  const bits = [...bytes].map((byte) => byte.toString(2).padStart(8, "0")).join("");
  const letters = bits.match(/.{5}/g) ?? [];
  return letters.map((five) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[parseInt(five, 2)]).join("");
}

function Totp({ account, onClose, onDone }: Props & { account: Data }) {
  const { error, isBusy, submit } = useWork();
  // The server only learns it once the code shows that the app has it.
  const [secret] = useState(() => base32(crypto.getRandomValues(new Uint8Array(20))));
  const label = encodeURIComponent(`rdns-panel:${account.name}`);
  const link = `otpauth://totp/${label}?secret=${secret}&issuer=rdns-panel`;
  const change = submit(async (field) => {
    const body = { password: field("password"), ...(!account.totp && { secret, code: field("code") }) };
    await send("PUT", "account/totp", body);
    onDone(account.totp ? "2FA বন্ধ হয়েছে" : "2FA চালু হয়েছে");
  });
  if (account.totp) {
    return (
      <Sheet title="2FA বন্ধ করুন" onClose={onClose}>
        <form className="stack" onSubmit={change}>
          <p>এরপর শুধু পাসওয়ার্ড দিয়েই ঢোকা যাবে।</p>
          <Problem error={error} />
          <Confirm />
          <button className="btn sure" disabled={isBusy}>বন্ধ করুন</button>
        </form>
      </Sheet>
    );
  }
  return (
    <Sheet title="2FA চালু করুন" onClose={onClose}>
      <form className="stack" onSubmit={change}>
        <p>Google Authenticator বা এমন কোনো অ্যাপ দিয়ে এই কোড স্ক্যান করুন।</p>
        <Qr text={link} />
        <p className="soft"><small>একই ফোনে হলে <a className="link" href={link}>অ্যাপে খুলুন</a>, বা হাতে লিখুন:</small></p>
        <code className="lu">{secret.match(/.{4}/g)!.join(" ")}</code>
        <Problem error={error} />
        <label>
          অ্যাপে যে 6 সংখ্যা দেখাচ্ছে
          <input className="f code" name="code" required autoComplete="one-time-code" inputMode="numeric" />
        </label>
        <Confirm />
        <button className="btn go" disabled={isBusy}>চালু করুন</button>
      </form>
    </Sheet>
  );
}

function Qr({ text }: { text: string }) {
  const { data, size } = useMemo(() => encodeQr(text, { border: 2 }), [text]);
  const path = data.flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="অ্যাপের জন্য QR কোড" shapeRendering="crispEdges">
      <path d={path} />
    </svg>
  );
}

function Passkey({ account, onClose, onDone }: Props & { account: Data }) {
  const { error, isBusy, submit } = useWork();
  const add = submit(async (field) => {
    const known = account.passkeys.map(({ id }) => id);
    await addPasskey(field("name"), field("password"), known);
    onDone("Passkey যোগ হয়েছে");
  });
  return (
    <Sheet title="নতুন passkey" onClose={onClose}>
      <form className="stack" onSubmit={add}>
        <Problem error={error} />
        <label>
          কী নামে মনে রাখবেন
          <input className="f" name="name" required maxLength={64} placeholder="আমার ফোন" autoComplete="off" />
        </label>
        <Confirm />
        <button className="btn go" disabled={isBusy}>যোগ করুন</button>
      </form>
    </Sheet>
  );
}
