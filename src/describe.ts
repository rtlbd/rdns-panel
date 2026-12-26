// What an alert of routedns-rs is about. It says so in English, as in Telegram.

import type { Alert } from "./api";
import type { IconName } from "./icons";
import { t } from "./lang";

interface Description {
  icon: IconName;
  title: string;
  /** The page with more about it */
  page?: string;
}

const KINDS: Record<string, Description> = {
  disk: { icon: "disk", title: t("Disk প্রায় ভরা", "The disk is almost full"), page: "system" },
  memory: { icon: "chip", title: t("RAM প্রায় ভরা", "The memory is almost full"), page: "system" },
  packets: { icon: "alert", title: t("UDP প্যাকেট হারাচ্ছে", "UDP packets are lost"), page: "system" },
  certificate: { icon: "cert", title: t("সার্টিফিকেটের মেয়াদ শেষের দিকে", "A certificate expires soon"), page: "servers" },
  "certificate-files": { icon: "cert", title: t("নতুন সার্টিফিকেট চলছে না", "The new certificate isn't used"), page: "servers" },
  tenants: { icon: "users", title: t("Tenant তালিকা আপডেট হচ্ছে না", "The list of tenants isn't updated"), page: "tenants" },
  list: { icon: "book", title: t("List লোড হচ্ছে না", "A list can't be loaded"), page: "lists" },
  lists: { icon: "book", title: t("Blocklist চলছে না", "The blocklists don't work"), page: "lists" },
  "bd-list": { icon: "book", title: t("বাংলাদেশি নামের list লোড হচ্ছে না", "A list of BD domains can't be loaded"), page: "lists" },
  "bd-lists": { icon: "book", title: t("বাংলাদেশি নামের পরিবর্তন চলছে না", "Changes of BD domains don't work"), page: "lists" },
  link: { icon: "server", title: t("অন্য সার্ভার সাড়া দিচ্ছে না", "The other server doesn't answer") },
  incoming: { icon: "server", title: t("অন্য সার্ভার থেকে query আসছে না", "No queries from the other server") },
  route: { icon: "server", title: t("SNI proxy দিয়ে যাওয়া যাচ্ছে না", "Sites can't be reached through the SNI proxy") },
  dns: { icon: "server", title: t("DNS সার্ভার উত্তর দিচ্ছে না", "A DNS server doesn't answer"), page: "servers" },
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
