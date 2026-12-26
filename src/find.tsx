// One field to get to a name, an address, a tenant or a page.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useData, type Ban, type Stats, type Tenant } from "./api";
import { count, isAddress, plural } from "./format";
import { Icon, type IconName } from "./icons";
import { t } from "./lang";
import { Go, TENANT } from "./parts";

interface Found {
  href: string;
  icon: IconName;
  title: string;
  note: string;
}
/** With other words for it */
export type Page = readonly [path: string, icon: IconName, name: string, words: string];

export function Find({ pages, onClose }: { pages: Page[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const { data: stats } = useData<Stats>("stats?hours=24&top=100", 300);
  const { data: tenants } = useData<{ tenants: Tenant[] }>("tenants", 300);
  const { data: bans } = useData<{ bans: Ban[] }>("bans", 300);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  const wanted = text.trim().toLowerCase();
  const found = wanted ? search(wanted, pages, stats, tenants?.tenants ?? [], bans?.bans ?? []) : [];
  const links = () => [...dialog.current!.querySelectorAll("a")];
  const move = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const all = [dialog.current!.querySelector("input")!, ...links()];
    all[all.indexOf(document.activeElement as HTMLAnchorElement) + step]?.focus();
  };
  return (
    <dialog
      ref={dialog}
      className="find"
      aria-label={t("সব জায়গায় খুঁজুন", "Search everywhere")}
      onClose={onClose}
      onKeyDown={move}
      onClick={(event) => event.target === dialog.current && dialog.current.close()}
    >
      <form onSubmit={(event) => (event.preventDefault(), links()[0]?.click())}>
        <Icon name="search" />
        <input
          type="text"
          enterKeyHint="go"
          placeholder={t("নাম, IP, tenant বা পাতা", "Name, IP, tenant or page")}
          aria-label={t("কী খুঁজছেন", "What to look for")}
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="button" className="tool" aria-label={t("বন্ধ করুন", "Close")} onClick={() => dialog.current!.close()}><Icon name="close" /></button>
      </form>
      {found.length > 0 && <ul className="list" onClick={onClose}>{found.map((one) => <li key={one.href}><Go {...one} /></li>)}</ul>}
      {wanted && found.length === 0 && <p className="empty">{t("এমন কিছু নেই।", "Nothing found.")}</p>}
    </dialog>
  );
}

function search(wanted: string, pages: Page[], stats: Stats | null, tenants: Tenant[], bans: Ban[]): Found[] {
  const has = (text: string) => text.toLowerCase().includes(wanted);
  const link = (page: string, value: string) => `#/${page}=${encodeURIComponent(value)}`;
  const isWhole = isAddress(wanted);
  const banned = new Set(bans.map(({ ip }) => ip));
  const counts = new Map(stats?.top.clients.map((row) => [row.value, row.count]));
  // A single digit is in all of them.
  const addresses = wanted.length > 1 ? [...new Set([...counts.keys(), ...banned])].filter((ip) => ip !== wanted && has(ip)) : [];
  const clients = [...(isWhole ? [wanted] : []), ...addresses.slice(0, 4)].map((ip): Found => {
    const queries = counts.get(ip);
    const notes = ["Client", banned.has(ip) && t("ban আছে", "banned"), queries && t(`24 ঘণ্টায় ${count(queries)}টা query`, `${plural(queries, "query", "queries")} in 24 hours`)];
    return { href: link("client?ip", ip), icon: "device", title: ip, note: notes.filter(Boolean).join(", ") };
  });
  const names = new Map([...(stats?.top.names ?? []), ...(stats?.top.blocked_names ?? [])].map((row) => [row.value, row.count]));
  const isName = /^[a-z0-9._-]+$/.test(wanted) && !/^[\d.]+$/.test(wanted);
  return [
    ...(isWhole ? clients : []),
    ...pages.filter(([path, , name, words]) => [path, name, words].some(has)).slice(0, 3)
      .map(([path, icon, name]): Found => ({ href: `#/${path}`, icon, title: name, note: t("পাতা", "Page") })),
    ...tenants.filter(({ code }) => has(code)).slice(0, 4)
      .map(({ code, status }): Found => ({ href: link("tenants?code", code), icon: "users", title: code, note: `Tenant, ${TENANT[status]}` })),
    ...(isWhole ? [] : clients),
    ...[...names].filter(([name]) => name !== wanted && has(name)).slice(0, 5)
      .map(([name, queries]): Found => ({ href: link("queries?name", name), icon: "list", title: name, note: t(`24 ঘণ্টায় ${count(queries)}টা query`, `${plural(queries, "query", "queries")} in 24 hours`) })),
    ...(isName ? [{ href: link("queries?name", wanted), icon: "search", title: wanted, note: t("নামে এটা আছে এমন সব query", "All queries with this in the name") } as const] : []),
    ...(isName && /[^.]\.[^.]/.test(wanted) ? [{ href: link("lists?check", wanted), icon: "book", title: wanted, note: t("নামটা চলে না বন্ধ, যাচাই করুন", "Check whether the name works or is blocked") } as const] : []),
  ];
}
