# rdns-panel

The dashboard of [routedns-rs](https://github.com/rtlbd/routedns-rs) for its
administrator, in Bengali. It only reads.

This is only a frontend: static files, for example on Cloudflare. The backend is
routedns-rs itself, and the browser talks to
[its API](https://github.com/rtlbd/routedns-rs#api) directly.

| Page | Content |
|---|---|
| Dashboard | Queries over time, what became of them, what needs attention, most frequent names, clients and lists |
| Query | The last queries and new ones as they come, with filters. Each one says why it got its answer: rule, list, cache or upstream server |
| Tenant | The active tenants, and the addresses that they come from |
| Server | Version and listeners, and response times and errors of each upstream server |

## Setup

1. Deploy the files to Cloudflare with `npm ci && npm run deploy`. Or let
   Cloudflare build this repository, with the build command `npm run build` and
   the directory `dist`.
2. Turn on the API of routedns-rs, and allow the address of the panel:

   ```toml
   [api]
   token = "${ROUTEDNS_API_TOKEN}"   # openssl rand -hex 32
   origins = ["https://panel.example.com"]

   [listeners.admin]
   address = "127.0.0.1:8080"
   protocol = "admin"
   ```

3. Make the API reachable over HTTPS, for example with a Cloudflare Tunnel. Only
   let `/api/` through, because the metrics of this listener need no token:

   ```yaml
   ingress:
     - hostname: dns-api.example.com
       path: ^/api/
       service: http://127.0.0.1:8080
     - service: http_status:404
   ```

4. Open the panel, and sign in with `https://dns-api.example.com` and the token.

The browser keeps the token until the tab is closed, or until signing out with
"Stay signed in on this device". It is only sent to the server that was entered.
Whoever has the token can see all queries. To make a token useless, change it in
routedns-rs and restart it.

The files have no secrets. To hide the panel from others as well, put it behind
Cloudflare Access. Don't do the same with the API: the browser couldn't get
through.

## Development

```sh
npm ci
npm run dev                # with "http://localhost:5173" in origins
npm run check && npm test
```
