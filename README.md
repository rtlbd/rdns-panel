# rdns-panel

The dashboard of [routedns-rs](https://github.com/rtlbd/routedns-rs) for its
administrator, in Bengali.

This is only a frontend: static files, for example on Cloudflare. The backend is
routedns-rs itself, and the browser talks to
[its API](https://github.com/rtlbd/routedns-rs#panel) directly.

| Page | Content |
|---|---|
| Dashboard | Queries, blocked and cached ones, and the time they took, for 1 hour up to 30 days and compared with the time before; what needs attention; and where most are, by name, client, tenant, result, type, list, listener and upstream |
| Query | The last queries and new ones as they come, with filters. Each one says why it got its answer, and its name can be blocked or allowed |
| Client | What one address asked for, from its last 1000 queries, with its tenants and a ban |
| Alert | What is wrong at the moment and what was before, with a test message to Telegram |
| Tenant | All tenants with their status, devices and connections. They can be suspended, and devices removed |
| IP ban | Banned addresses, for a time or forever |
| Why it doesn't work | What stops a tenant: the subscription, a ban, too many devices, DNS or the proxy, and what helps |
| Proxy | Who gets through the SNI proxy and who doesn't, passes given by hand, and whether those without one are turned away |
| Routes of names | Through which servers each name goes, in order, which one is used now, and which are off (needs `[site-routes]`, routedns-rs v0.6.0) |
| Lists | Names for tenants with a subscription, blocklists and allowlists, and what happens to a name |
| Server | Version, listeners, certificates, and response times and errors of each upstream server, and the links with other servers and their encryption |
| System | Processor, memory, load, disk and network of the machine, now and over time, and what routedns-rs uses of them |
| Account | Password, codes of an app (2FA), passkeys, and signing out other devices |
| Guide and API | How to do the usual things, and every request of the API with an example. They can be tried there |

Each page is as it was left when somebody comes back to it, and the back button of a
phone closes a sheet before it leaves the page. All of that is in `src/way.ts`.

It is in Bengali and English, for day and night. Texts are next to each other in the
code: `t("বাংলা", "English")`.

The search at the top, or the keys `/` and Ctrl+K, finds names, addresses, tenants
and pages.

Pages for parts that aren't in the configuration of routedns-rs say so.

## Several servers

Click the name of the server at the top to add another one. Each has an account of
its own, and only the browser knows them all: the servers don't talk to each other
for this. Tenants, IP bans and lists are shown for all servers together, and
suspending, banning and adding names changes all of them. The other pages show the
chosen server.

If a server is off, the panel says where the change wasn't made, and offers to try
it again. It doesn't make it by itself later. The page then shows what isn't the
same on all servers, and can settle it. Every server chooses its own routes, so
these may differ.

## Setup

[These steps](https://github.com/rtlbd/routedns-rs/tree/main/examples/two-servers#১০-ওয়েব-প্যানেল),
in Bengali, are for the example with two servers. In short:

1. Deploy the files to Cloudflare with
   `npm ci && npm run deploy -- --domain panel.example.com`. Or let
   Cloudflare build this repository, with the build command `npm run build` and
   the directory `dist`.
2. Turn on the panel in routedns-rs, and allow its address:

   ```toml
   [panel]
   file = "/data/panel.db"
   origins = ["https://panel.example.com"]

   [listeners.admin]
   address = "127.0.0.1:8080"
   protocol = "admin"
   panel = true
   ```

3. Make the API reachable over HTTPS, for example with a Cloudflare Tunnel. Only
   let `/api/` through, because the metrics of this listener need no password:

   ```yaml
   ingress:
     - hostname: dns-api.example.com
       path: ^/api/
       service: http://127.0.0.1:8080
     - service: http_status:404
   ```

4. Open the panel, and enter `https://dns-api.example.com`. The first time, it asks
   for the setup code from the log of routedns-rs to create the account.
5. Turn on 2FA or add a passkey under "একাউন্ট". Do it at the final address of
   the panel, since passkeys only work there.

After losing the password, app or passkey, get a new setup code with
`routedns-rs --reset-panel config.toml`.

The browser keeps the session until the tab is closed, or for 30 days if that was
chosen. Each session is only sent to its own server. Queries and statistics
stay on that server.

The files have no secrets. To hide the panel from others as well, put it behind
Cloudflare Access. Don't do the same with the API: the browser couldn't get
through.

## Development

```sh
npm ci
npm run dev                # with "http://localhost:5173" in origins
npm run check && npm test
```

## Releases

1. Actions > Prepare release > Run workflow, and choose `patch`, `minor` or
   `major`. This needs green tests on `main`. It opens a pull request that
   changes the version in `package.json` and `package-lock.json`.
2. Merge the pull request. After the tests, CI drafts a release with the list of
   changes.
3. Check the draft and publish it. This creates the Git tag.

A release deploys nothing. To deploy one, or to go back to it:

```sh
git fetch --tags && git checkout v1.2.3
npm ci && npm run deploy -- --domain panel.example.com
```

Once, in Settings > Actions > General, "Allow GitHub Actions to create and
approve pull requests" has to be on. Otherwise the first step only gives a link
to open the pull request.
