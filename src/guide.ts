// How to do something with routedns-rs, in a few steps. Its README has the rest.

import type { IconName } from "./icons";
import { t } from "./lang";

export interface Topic {
  id: string;
  icon: IconName;
  title: string;
  steps: string[];
  code?: string;
  /** Where that is in the panel */
  page?: [string, string];
  /** The section of the README */
  more: string;
}

export const README = "https://github.com/rtlbd/routedns-rs#";

export const GUIDE: [string, Topic[]][] = [
  [t("শুরু", "Start"), [
    {
      id: "connect", icon: "server", title: t("প্যানেলে সার্ভার জোড়া", "Connect a server to the panel"),
      steps: [
        t("সার্ভারের কনফিগে [panel] আর admin listener দিন। origins মানে প্যানেলের নিজের ঠিকানা, শেষে / ছাড়া।", "Add [panel] and an admin listener to the configuration of the server. origins is the address of the panel itself, without / at the end."),
        t("সার্ভার চালু করলে log-এ একটা setup code আসে। সেটা এক ঘণ্টা চলে।", "When the server starts, its log has a setup code. It works for an hour."),
        t("উপরে সার্ভারের নামে চাপুন, সার্ভার যোগ করুন, তারপর code দিয়ে একাউন্ট বানান।", "Tap the name of the server at the top, add a server, and create the account with the code."),
      ],
      code: `[panel]\nfile = "/data/panel.db"\norigins = ["https://panel.example.com"]\n\n[listeners.admin]\naddress = ":8443"\nprotocol = "admin"\nserver-crt = "/certs/fullchain.pem"\nserver-key = "/certs/privkey.pem"\npanel = true`,
      more: "panel",
    },
    {
      id: "make", icon: "play", title: t("রোজকার command", "Everyday commands"),
      steps: [
        t("দুই সার্ভারের সেটআপে এগুলো ~/rdns ফোল্ডার থেকে চালান। Proxy সার্ভারে dns-এর জায়গায় proxy লিখুন।", "With the setup for two servers, run these in the folder ~/rdns. On the proxy server, write proxy instead of dns."),
        t("আপডেট আগে proxy সার্ভারে, তারপর DNS সার্ভারে। নতুনটা চালু না হলে নিজে থেকে আগেরটায় ফেরে।", "Update the proxy server first, then the DNS server. If the new version doesn't start, it goes back by itself."),
      ],
      code: t(
        "make up dns        # চালু\nmake status dns    # চলছে কি না\nmake logs dns      # log\nmake backup dns    # backup\nmake update dns    # নতুন ভার্সন\nmake back dns      # আগের ভার্সন",
        "make up dns        # start\nmake status dns    # does it run\nmake logs dns      # log\nmake backup dns    # backup\nmake update dns    # new version\nmake back dns      # previous version",
      ),
      more: "docker",
    },
    {
      id: "lost", icon: "key", title: t("পাসওয়ার্ড বা 2FA হারালে", "Lost password or 2FA"),
      steps: [
        t("সার্ভারে নিচের command দিয়ে নতুন setup code নিন।", "Get a new setup code on the server with one of these commands."),
        t("লগিনের নিচে “পাসওয়ার্ড বা কোড হারিয়েছে?”-তে চেপে code-টা দিন। আগের একাউন্টের জায়গায় নতুনটা বসবে, বাকি সব থাকবে।", "Tap “Lost the password or the code?” below the sign-in, and enter it. The new account replaces the old one, and everything else stays."),
      ],
      code: "make code dns\n\ndocker exec routedns /routedns-rs --reset-panel /etc/routedns-rs/config.toml",
      more: "panel",
    },
  ]],
  [t("কাস্টমার", "Customers"), [
    {
      id: "why", icon: "help", title: t("একজনের চলছে না", "It doesn't work for a customer"),
      steps: [
        t("“কেন চলছে না” পাতায় তার কোড লিখুন। সাবস্ক্রিপশন, ban, ডিভাইস, DNS আর pass একে একে দেখাবে।", "Write the code on the page “Why it doesn't work”. It goes through subscription, ban, devices, DNS and the pass."),
        t("DNS আর proxy আলাদা সার্ভারে থাকলে দুটোতেই দেখুন, প্রতিটা শুধু নিজের অংশ জানে।", "If DNS and the proxy are on different servers, look at both. Each only knows its own part."),
      ],
      page: ["diagnose", t("কেন চলছে না", "Why it doesn't work")], more: "why-it-doesnt-work",
    },
    {
      id: "suspend", icon: "users", title: t("Tenant suspend আর ডিভাইস", "Suspend a tenant, and its devices"),
      steps: [
        t("Suspend করলে সঙ্গে সঙ্গে সংযোগ কাটে, আর restart-এর পরেও থাকে।", "Suspending closes its connections at once, and stays after a restart."),
        t("ডিভাইসের জায়গা ভরে গেলে পুরনো ডিভাইস সরান বা সব রিসেট করুন।", "If all places for devices are taken, remove an old one, or reset all."),
      ],
      page: ["tenants", t("Tenant", "Tenants")], more: "device-lock",
    },
    {
      id: "ban", icon: "wall", title: t("IP ban", "IP bans"),
      steps: [
        t("Ban করা IP কোনো listener থেকে উত্তর পায় না, খোলা সংযোগও কাটে।", "A banned address gets no answers from any listener, and its connections are closed."),
        t("মোবাইল অপারেটরের এক IP অনেকের হতে পারে, তাই স্থায়ী ban-এর আগে ভাবুন।", "Many customers of a mobile operator can share one address, so think twice before a ban without end."),
      ],
      page: ["bans", t("IP ban", "IP bans")], more: "bans-and-limits",
    },
  ]],
  [t("BD ডোমেইন ও proxy", "BD domains and the proxy"), [
    {
      id: "bd", icon: "book", title: t("BD ডোমেইন যোগ", "Add a BD domain"),
      steps: [
        t("তালিকায় থাকা নাম শুধু সাবস্ক্রিপশন থাকলে চলে। বাকি সব সাইট সবার চলে।", "Names on the list only work with a subscription. All other sites work for everyone."),
        t("*.mybank.example মানে mybank.example আর তার নিচের সবকিছু।", "*.mybank.example stands for mybank.example and everything below it."),
        t("নাম দুই সার্ভারেই থাকতে হয়। প্যানেল থেকে যোগ করলে নিজেই দুটোতে যায়।", "The name has to be on both servers. The panel adds it to both by itself."),
      ],
      page: ["lists", t("তালিকা", "Lists")], more: "bangladeshi-names",
    },
    {
      id: "routes", icon: "fork", title: t("ডোমেইনের পথ আর ব্যাকআপ", "Routes of domains, and backups"),
      steps: [
        t("Proxy সার্ভারের কনফিগে [site-routes] দিন, তারপর restart করুন।", "Add [site-routes] to the configuration of the proxy server, and restart it."),
        t("প্রতিটা ডোমেইনের সার্ভার ক্রমে দিন। প্রথমটা না চললে পরেরটায় যায়, ঠিক হলে আবার ফেরে।", "Give each domain its servers in order. If the first one fails, the next one takes over, and it goes back later."),
        t("ডোমেইনটা BD তালিকায় না থাকলে পথ কাজে লাগে না।", "A route has no effect unless the domain is on the BD list."),
      ],
      code: `[site-routes]\nfile = "/data/routes.json"\nresolver = "cache"`,
      page: ["routes", t("ডোমেইনের পথ", "Domain routes")], more: "servers-from-the-api",
    },
    {
      id: "enforce", icon: "gate", title: t("শুধু কাস্টমারকে proxy-তে ঢুকতে দেওয়া", "Only let customers use the proxy"),
      steps: [
        t("শুরুতে “শুধু দেখা” রাখুন, আর কয়েক দিন দেখুন কারা pass ছাড়া আসছে।", "Begin with “Only watch”, and see for some days who comes without a pass."),
        t("আসল কাস্টমার না থাকলে “আটকানো” দিন।", "Once no real customers are among them, choose “Enforce”."),
        t("একজন আটকে গেলে শুধু তার IP-কে কিছুক্ষণের pass দিন।", "If one customer is turned away, give just that address a pass for a while."),
      ],
      page: ["proxy", "Proxy"], more: "subscribers",
    },
    {
      id: "link", icon: "server", title: t("দুই সার্ভারের মাঝে encryption", "Encryption between two servers"),
      steps: [
        t("দুই সার্ভারের কনফিগে একই shared-secret দিন। না দিলে কাস্টমারের IP আর কোড পথে পড়া যায়।", "Put the same shared-secret into both configurations. Without it, others on the way can read the addresses and codes of customers."),
        t("চালু বা বন্ধ করা যায় সার্ভার পাতা থেকে, restart ছাড়া।", "It can be turned on and off on the page Server, without a restart."),
      ],
      code: "openssl rand -hex 32",
      page: ["servers", t("সার্ভার", "Server")], more: "dns-on-another-server",
    },
  ]],
  [t("খবর আর তথ্য", "Alerts and data"), [
    {
      id: "telegram", icon: "bell", title: t("Telegram-এ alert", "Alerts on Telegram"),
      steps: [
        t("Telegram-এ @BotFather-কে /newbot লিখুন, একটা token দেবে। তারপর নতুন bot-কে যেকোনো কিছু লিখুন।", "Write /newbot to @BotFather on Telegram, which gives you a token. Then write something to the new bot."),
        t("getUpdates-এর উত্তরে \"chat\":{\"id\": এর পরের সংখ্যাটাই chat।", "In the answer of getUpdates, the number after \"chat\":{\"id\": is the chat."),
        t("কনফিগে বসিয়ে restart করুন, তারপর Alert পাতায় টেস্ট চাপুন।", "Put both into the configuration, restart, and press Test on the page Alerts."),
      ],
      code: `[alerts]\nname = "Proxy"\nfile = "/data/alerts.json"\n\n[alerts.telegram]\ntoken = "\${TELEGRAM_TOKEN}"\nchat = "\${TELEGRAM_CHAT}"`,
      page: ["alerts", t("Alert", "Alerts")], more: "alerts",
    },
    {
      id: "kept", icon: "disk", title: t("কোন তথ্য কতদিন থাকে", "What is kept, and for how long"),
      steps: [
        t("Query আর হিসাব 30 দিন থাকে, সার্ভারের নিজের SQLite ফাইলে। 10 লাখ query-তে প্রায় 200 MB লাগে।", "Queries and numbers are kept for 30 days, in an SQLite file on the server. A million queries take about 200 MB."),
        t("প্যানেল নিজে কিছু জমা রাখে না। ব্রাউজার সরাসরি আপনার সার্ভারের সাথে কথা বলে।", "The panel itself keeps nothing. The browser talks to your server directly."),
      ],
      more: "panel",
    },
  ]],
];
