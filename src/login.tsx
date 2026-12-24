import { useState, type FormEvent } from "react";
import { Logo, Problem } from "./parts";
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
    <form className="card login" onSubmit={submit}>
      <h1 className="brand"><Logo />RouteDNS</h1>
      <Problem error={error} />
      <label>
        Address of the server
        <input name="address" required defaultValue={lastUrl()} placeholder="https://dns-api.example.com" autoComplete="url" spellCheck={false} />
      </label>
      <label>
        API token
        <input name="token" type="password" required autoComplete="current-password" />
      </label>
      <label className="keep">
        <input name="keep" type="checkbox" />
        Stay signed in on this device
      </label>
      <button className="primary" disabled={isBusy}>{isBusy ? "Connecting" : "Sign in"}</button>
    </form>
  );
}
