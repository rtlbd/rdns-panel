// What an alert of routedns-rs is about. It says so in English, as in Telegram.

import type { Alert } from "./api";
import type { IconName } from "./icons";

interface Description {
  icon: IconName;
  title: string;
  /** The page with more about it */
  page?: string;
}

const KINDS: Record<string, Description> = {
  disk: { icon: "disk", title: "Disk প্রায় ভরা", page: "system" },
  memory: { icon: "chip", title: "RAM প্রায় ভরা", page: "system" },
  packets: { icon: "alert", title: "UDP প্যাকেট হারাচ্ছে", page: "system" },
  certificate: { icon: "cert", title: "সার্টিফিকেটের মেয়াদ শেষের দিকে", page: "servers" },
  "certificate-files": { icon: "cert", title: "নতুন সার্টিফিকেট চলছে না", page: "servers" },
  tenants: { icon: "users", title: "Tenant তালিকা আপডেট হচ্ছে না", page: "tenants" },
  list: { icon: "book", title: "List লোড হচ্ছে না", page: "lists" },
  lists: { icon: "book", title: "Blocklist চলছে না", page: "lists" },
  "bd-list": { icon: "book", title: "বাংলাদেশি নামের list লোড হচ্ছে না", page: "lists" },
  "bd-lists": { icon: "book", title: "বাংলাদেশি নামের পরিবর্তন চলছে না", page: "lists" },
  link: { icon: "server", title: "অন্য সার্ভার সাড়া দিচ্ছে না" },
  incoming: { icon: "server", title: "অন্য সার্ভার থেকে query আসছে না" },
  route: { icon: "server", title: "SNI proxy দিয়ে যাওয়া যাচ্ছে না" },
  dns: { icon: "server", title: "DNS সার্ভার উত্তর দিচ্ছে না", page: "servers" },
};

/** `about` is the file, list or server. A newer server can have other kinds. */
export function describe({ id, text }: Alert): Description & { about: string } {
  const [kind = ""] = id.split(":", 1);
  const known = Object.hasOwn(KINDS, kind) ? KINDS[kind] : undefined;
  if (!known) return { icon: "alert", title: text, about: "" };
  // The ID of a list has its address, which can have a password.
  const quoted = /"([^"]+)"/.exec(text)?.[1] ?? "";
  const about = ["list", "bd-list", "route"].includes(kind) ? quoted : id.slice(kind.length + 1);
  return { ...known, about };
}
