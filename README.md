# rdns-panel

The dashboard of [routedns-rs](https://github.com/rtlbd/routedns-rs) for its
administrator. It runs on Cloudflare Workers and only reads.

| Page | Content |
|---|---|
| Overview | Queries over time, share of blocked and cached ones, most frequent names, clients, lists and upstream servers |
| Queries | The last queries and new ones as they come, with filters. Each one says why it got its answer: rule, list, cache or upstream server |
| Upstreams | Response times, response codes and errors of each upstream server |

```
Browser -> Cloudflare Access -> Worker (this) -> Cloudflare Tunnel -> routedns-rs
```

The token of routedns-rs never gets to the browser, and queries aren't stored at
Cloudflare. The Worker checks the sign-in of Access itself, and answers nobody as
long as Access isn't configured.

## Setup

1. Turn on the [API](https://github.com/rtlbd/routedns-rs#api) of routedns-rs, and
   make its admin listener reachable with a Cloudflare Tunnel. Protect the name of
   the tunnel in Access as well, with a service token.
2. Set `routes` in `wrangler.jsonc` to the name of the panel, such as
   `{ "pattern": "panel.example.com", "custom_domain": true }`.
3. Add an application for this name in Cloudflare Access, with a policy for
   yourself only.
4. Set the secrets with `npx wrangler secret put NAME`:

   | Name | Value |
   |---|---|
   | `RDNS_API_URL` | Address of the tunnel, such as `https://dns-api.example.com` |
   | `RDNS_API_TOKEN` | `token` in `[api]` of routedns-rs |
   | `ACCESS_TEAM_DOMAIN` | Such as `example.cloudflareaccess.com` |
   | `ACCESS_AUD` | "Application Audience (AUD) Tag" of the panel in Access |
   | `ORIGIN_ACCESS_CLIENT_ID`, `ORIGIN_ACCESS_CLIENT_SECRET` | The service token for the tunnel |

5. `npm ci && npm run deploy`

## Development

```sh
npm ci
cp .dev.vars.example .dev.vars   # and enter the token of a local routedns-rs
npm run dev:worker               # the API, on port 8787
npm run dev                      # the pages, which use it
npm run check && npm test
```

`src/worker` is the Worker, `src/app` what runs in the browser.
