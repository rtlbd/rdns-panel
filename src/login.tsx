import { useState, type FormEvent } from "react";
import { Problem } from "./parts";
import { lastUrl, signIn } from "./server";

export function Login({ problem }: { problem: string | null }) {
  const [error, setError] = useState(problem);
  const [isBusy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await signIn(String(form.get("address")), String(form.get("token")), form.has("keep"));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem));
      setBusy(false);
    }
  };
  return (
    <section className="login">
      <form className="card stack" onSubmit={submit}>
        <div>
          <h1>rdns-panel</h1>
          <p className="soft">শুধু এডমিনের জন্য</p>
        </div>
        <Problem error={error} />
        <label>
          সার্ভারের ঠিকানা
          <input className="f" name="address" required defaultValue={lastUrl()} placeholder="dns-api.example.com" autoComplete="url" autoCapitalize="off" inputMode="url" spellCheck={false} />
        </label>
        <label>
          API token
          <input className="f" name="token" type="password" required autoComplete="current-password" />
        </label>
        <label className="keep">
          <input name="keep" type="checkbox" />
          এই ডিভাইসে মনে রাখুন
        </label>
        <button className="btn go" disabled={isBusy}>{isBusy ? "ঢুকছে…" : "ঢুকুন"}</button>
      </form>
    </section>
  );
}
