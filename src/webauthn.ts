// Passkeys: turns what browsers have into what the API of routedns-rs takes.

import { t } from "./lang";
import { ask, send, signIn } from "./server";

export const hasPasskeys = "PublicKeyCredential" in globalThis;

export function encode(bytes: ArrayBuffer | Uint8Array): string {
  const text = String.fromCharCode(...new Uint8Array(bytes));
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function decode(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
}

/** Browsers don't say much about why it failed. */
function explain(problem: unknown): never {
  const name = problem instanceof DOMException ? problem.name : "";
  if (name === "NotAllowedError" || name === "AbortError") throw new Error(t("Passkey দেওয়া হয়নি, বা সময় শেষ হয়ে গেছে।", "No passkey was given, or it took too long."));
  if (name === "InvalidStateError") throw new Error(t("এই ডিভাইসের passkey আগে থেকেই যোগ করা আছে।", "This device has a passkey here already."));
  throw problem;
}

export async function signInWithPasskey(url: string, keep: boolean) {
  const { challenge } = await ask<{ challenge: string }>(url, "login/challenge", {});
  const publicKey = { challenge: decode(challenge), userVerification: "required" } as const;
  const passkey = (await navigator.credentials.get({ publicKey }).catch(explain)) as PublicKeyCredential;
  const response = passkey.response as AuthenticatorAssertionResponse;
  const body = {
    response: {
      id: passkey.id,
      client_data: encode(response.clientDataJSON),
      authenticator_data: encode(response.authenticatorData),
    },
    signature: encode(response.signature),
    keep,
  };
  await signIn(url, "login/passkey", body, keep);
}

export async function addPasskey(name: string, password: string, known: string[]) {
  const options = await send<{ challenge: string; user_id: string; user_name: string }>("POST", "account/challenge", { password });
  const publicKey: PublicKeyCredentialCreationOptions = {
    challenge: decode(options.challenge),
    rp: { name: "rdns-panel" },
    user: { id: decode(options.user_id), name: options.user_name, displayName: options.user_name },
    // Those that the server can check
    pubKeyCredParams: [-7, -8, -257].map((alg) => ({ type: "public-key", alg })),
    authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
    excludeCredentials: known.map((id) => ({ type: "public-key", id: decode(id) })),
  };
  const passkey = (await navigator.credentials.create({ publicKey }).catch(explain)) as PublicKeyCredential;
  const response = passkey.response as AuthenticatorAttestationResponse;
  const key = response.getPublicKey();
  if (!key) throw new Error(t("এই ধরনের passkey চলে না।", "This kind of passkey doesn't work."));
  await send("POST", "account/passkeys", {
    name,
    algorithm: response.getPublicKeyAlgorithm(),
    public_key: encode(key),
    response: {
      id: passkey.id,
      client_data: encode(response.clientDataJSON),
      authenticator_data: encode(response.getAuthenticatorData()),
    },
  });
}
