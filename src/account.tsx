import { useMemo, useState } from "react";
import { encode as encodeQr } from "uqr";
import { useData, type Account as Data } from "./api";
import { ago, count, day } from "./format";
import { Icon } from "./icons";
import { t } from "./lang";
import { Look } from "./look";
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
    if (await work.run(() => send("DELETE", `account/passkeys/${id}`))) done(t(`${name} মোছা হয়েছে`, `${name} removed`));
  };
  const others = data.sessions - 1;
  return (
    <>
      <div className="top">
        <h1>{t("একাউন্ট", "Account")} <span className="soft">{data.name}</span></h1>
        <button className="btn" onClick={() => signOut()}><Icon name="out" />{t("বের হোন", "Sign out")}</button>
      </div>
      <Problem error={error ?? work.error} />
      <div className="settings">
        <section>
          <h2>{t("লগিন", "Signing in")}</h2>
          <ul className="list">
            <li><Go icon="lock" title={t("পাসওয়ার্ড বদলান", "Change the password")} note={t("বদলালে অন্য সব ডিভাইস বের হয়ে যাবে", "This signs out all your other devices")} onClick={() => setOpen("password")} /></li>
            <li>
              <Go icon="device" title={t("দুই ধাপের লগিন (2FA)", "Two-step sign-in (2FA)")} note={t("পাসওয়ার্ডের সাথে অ্যাপের কোড লাগবে", "Asks for a code from an app after the password")} onClick={() => setOpen("totp")}>
                <span className={`pill ${data.totp ? "ok" : "off"}`}>{data.totp ? t("চালু", "On") : t("বন্ধ", "Off")}</span>
              </Go>
            </li>
          </ul>
        </section>
        <section>
          <h2>{t("লগিন করা ডিভাইস", "Signed-in devices")}</h2>
          <div className="row">
            <p className="text">{others > 0 ? t(`এটা ছাড়া আরও ${count(others)}টা`, `${count(others)} besides this one`) : t("শুধু এটাই", "Only this one")}</p>
            {others > 0 && (
              <button className="btn" disabled={work.isBusy} onClick={async () => (await work.run(() => send("DELETE", "account/sessions"))) && done(t("অন্য সব ডিভাইস বের হয়ে গেছে", "All other devices are signed out"))}>{t("বাকিগুলো বের করুন", "Sign out the others")}</button>
            )}
          </div>
        </section>
        <section>
          <h2>Passkey</h2>
          <ul className="list">
            {data.passkeys.map((passkey) => (
              <li key={passkey.id} className="row">
                <Icon name="key" />
                <span className="text">
                  <b>{passkey.name}</b>
                  <small>{passkey.used_at ? t(`শেষ ব্যবহার ${ago(passkey.used_at)}`, `Last used ${ago(passkey.used_at)}`) : t(`${day(passkey.created_at)}-এ যোগ, এখনো ব্যবহার হয়নি`, `Added on ${day(passkey.created_at)}, not used yet`)}</small>
                  {passkey.host !== window.location.hostname && <small>{t(<>শুধু {passkey.host}-এ চলে</>, <>Only works on {passkey.host}</>)}</small>}
                </span>
                <button className="btn" disabled={work.isBusy} aria-label={t(`${passkey.name} মুছুন`, `Remove ${passkey.name}`)} onClick={() => void remove(passkey)}>{t("মুছুন", "Remove")}</button>
              </li>
            ))}
            {hasPasskeys ? (
              <li><Go icon="plus" title={t("নতুন passkey", "New passkey")} note={t("আঙুলের ছাপ, মুখ বা PIN দিয়ে ঢুকুন, পাসওয়ার্ড ছাড়াই", "Sign in with a fingerprint, your face or a PIN, without a password")} onClick={() => setOpen("passkey")} /></li>
            ) : (
              <li className="empty">{t("এই ব্রাউজারে passkey চলে না", "This browser doesn't support passkeys")}</li>
            )}
          </ul>
        </section>
        <Look />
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
    {t("এখনকার পাসওয়ার্ড", "Current password")}
    <input className="f" name="password" type="password" required autoComplete="current-password" />
  </label>
);

function Password({ name, onClose, onDone }: Props & { name: string }) {
  const { error, isBusy, submit } = useWork();
  const change = submit(async (field) => {
    if (field("new") !== field("again")) throw new Error(t("দুইবার একই পাসওয়ার্ড লেখা হয়নি।", "The two passwords aren't the same."));
    await send("PUT", "account/password", { password: field("password"), new_password: field("new") });
    onDone(t("পাসওয়ার্ড বদলেছে", "The password is changed"));
  });
  return (
    <Sheet title={t("পাসওয়ার্ড বদলান", "Change the password")} onClose={onClose}>
      <form className="stack" onSubmit={change}>
        <input hidden readOnly autoComplete="username" value={name} />
        <Problem error={error} />
        <Confirm />
        <label>
          {t("নতুন পাসওয়ার্ড", "New password")}
          <input className="f" name="new" type="password" required minLength={12} autoComplete="new-password" />
          <small className="soft">{t("অন্তত 12 অক্ষর", "At least 12 characters")}</small>
        </label>
        <label>
          {t("আবার লিখুন", "Once more")}
          <input className="f" name="again" type="password" required autoComplete="new-password" />
        </label>
        <button className="btn go" disabled={isBusy}>{t("বদলান", "Change")}</button>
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
    onDone(account.totp ? t("2FA বন্ধ হয়েছে", "2FA is off") : t("2FA চালু হয়েছে", "2FA is on"));
  });
  if (account.totp) {
    return (
      <Sheet title={t("2FA বন্ধ করুন", "Turn off 2FA")} onClose={onClose}>
        <form className="stack" onSubmit={change}>
          <p>{t("এরপর শুধু পাসওয়ার্ড দিয়েই ঢোকা যাবে।", "After this, the password alone is enough to sign in.")}</p>
          <Problem error={error} />
          <Confirm />
          <button className="btn sure" disabled={isBusy}>{t("বন্ধ করুন", "Turn off")}</button>
        </form>
      </Sheet>
    );
  }
  return (
    <Sheet title={t("2FA চালু করুন", "Turn on 2FA")} onClose={onClose}>
      <form className="stack" onSubmit={change}>
        <p>{t("Google Authenticator বা এমন কোনো অ্যাপ দিয়ে এই কোড স্ক্যান করুন।", "Scan this code with an app such as Google Authenticator.")}</p>
        <Qr text={link} />
        <p className="soft"><small>{t(<>একই ফোনে হলে <a className="link" href={link}>অ্যাপে খুলুন</a>, বা হাতে লিখুন:</>, <>On the same phone, <a className="link" href={link}>open it in the app</a>, or type this:</>)}</small></p>
        <code className="lu">{secret.match(/.{4}/g)!.join(" ")}</code>
        <Problem error={error} />
        <label>
          {t("অ্যাপে যে 6 সংখ্যা দেখাচ্ছে", "The 6 digits in the app")}
          <input className="f code" name="code" required autoComplete="one-time-code" inputMode="numeric" />
        </label>
        <Confirm />
        <button className="btn go" disabled={isBusy}>{t("চালু করুন", "Turn on")}</button>
      </form>
    </Sheet>
  );
}

function Qr({ text }: { text: string }) {
  const { data, size } = useMemo(() => encodeQr(text, { border: 2 }), [text]);
  const path = data.flatMap((row, y) => row.map((isDark, x) => (isDark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t("অ্যাপের জন্য QR কোড", "QR code for the app")} shapeRendering="crispEdges">
      <path d={path} />
    </svg>
  );
}

function Passkey({ account, onClose, onDone }: Props & { account: Data }) {
  const { error, isBusy, submit } = useWork();
  const add = submit(async (field) => {
    const known = account.passkeys.map(({ id }) => id);
    await addPasskey(field("name"), field("password"), known);
    onDone(t("Passkey যোগ হয়েছে", "The passkey is added"));
  });
  return (
    <Sheet title={t("নতুন passkey", "New passkey")} onClose={onClose}>
      <form className="stack" onSubmit={add}>
        <Problem error={error} />
        <label>
          {t("কী নামে মনে রাখবেন", "A name to recognise it by")}
          <input className="f" name="name" required maxLength={64} placeholder={t("আমার ফোন", "My phone")} autoComplete="off" />
        </label>
        <Confirm />
        <button className="btn go" disabled={isBusy}>{t("যোগ করুন", "Add")}</button>
      </form>
    </Sheet>
  );
}
