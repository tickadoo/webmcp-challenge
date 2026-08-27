# tickadoo — book a West End night with your agent

**Live product:** [www.tickadoo.com](https://www.tickadoo.com) · [West End product page](https://www.tickadoo.com/london/the-lion-king-tickets)

This repository is a **public snapshot of the WebMCP layer** shipped in [tickadoo/frontend#2935](https://github.com/tickadoo/frontend/pull/2935) at commit [`c8a0fa0`](https://github.com/tickadoo/frontend/commit/c8a0fa0b6abe0eeb72e91ae22eccfa38025abfc2) (27 Aug 2026). The live site is the runnable product. The private monorepo is not opened.

Score **#2935 / this snapshot**, not earlier work. Before 25 Aug 2026 the page only registered a thin `tickadoo_search` proxy. Challenge-dated work is 25 Aug 2026 onward; this tree is that PR delta.

License: MIT.

## What an agent can do

On the live tab the page registers these tools (no payment tool):

| Tool | Role |
| --- | --- |
| `search_events` | Search the catalogue. Updates the visible search / city listing when those pages are open. Returns `product_id` for availability. |
| `get_availability` | Live dates and prices for one product. Highlights or selects the date on the product or booking calendar. Does not place an order. |
| `whats_on_tonight` | Tonight's listings. West End queries infer London. On home / search / a London listing, opens `/london/today`. |
| `tickadoo_open_product` | Navigate the current tab to a product, search, city listing, or booking-date page only. |

Also present (read-only catalogue helpers): `tickadoo_search` (same search as `search_events`), `get_experience_details`, `tickadoo_cities`.

**Checkout is a human Book click.** There is no payment tool. Agent navigation cannot open checkout, cart, or account.

## How it works

1. The existing Cloudflare Worker (`apps/www`) calls `document.modelContext.registerTool` (WebMCP). Older lab images fall back to `navigator.modelContext`.
2. Tool handlers `POST` JSON-RPC `tools/call` to `https://mcp.tickadoo.com/mcp`.
3. Search / tonight / availability also publish a live-page intent (`tkd:webmcp-live-page`). The open tab updates visible search or listings, or highlights calendar dates. The product page does not auto-jump to `/book`.
4. `tickadoo_open_product` is gated: HTTPS `tickadoo.com` / `www.tickadoo.com`, product / search / city / booking-date surfaces only.

This snapshot is the WebMCP layer only. It is not a standalone app. Sibling modules (`date-scope`, `strip-locale-prefix`, `@tickadoo/shared`) stay in the private monorepo.

## Test it

1. Open the live page in **ChatGPT's in-app browser**, or Chrome with `chrome://flags/#enable-webmcp-testing`.
2. Suggested start: `https://www.tickadoo.com/london/the-lion-king-tickets` (or `https://www.tickadoo.com/london`, `https://www.tickadoo.com/search`).
3. Ask the model to use the page tools. Watch the **open tab**, not only JSON.

Example prompts:

- "What's on in the West End tonight?"
- "Search for West End theatre in London."
- "Check availability this weekend. Highlight the date on the calendar. Do not pay."
- "Open the product page so I can review Book myself."

The Chrome Origin-Trial token is empty (`WEBMCP_ORIGIN_TRIAL_TOKEN` unset). Feature detection still registers tools when the browser exposes `document.modelContext`.

## Paths in this repo

Sources were fetched via the GitHub contents API from `tickadoo/frontend` @ `c8a0fa0` and flattened from `apps/www/src/lib/` → `src/lib/`. `JUDGES.md` is the in-repo buyer-path note from `apps/www/JUDGES.md`.

```
src/lib/webmcp.ts
src/lib/webmcp.test.ts
src/lib/webmcp-page-context.ts
src/lib/webmcp-page-context.test.ts
src/lib/webmcp-origin-trial.ts
src/lib/webmcp-origin-trial.test.ts
src/lib/webmcp-live-page.ts
src/lib/webmcp-live-page.test.ts
src/lib/use-webmcp-live-page.ts
src/lib/use-webmcp-live-page.test.tsx
src/lib/use-webmcp-calendar-highlight.ts
src/lib/use-webmcp-calendar-highlight.test.tsx
JUDGES.md
LICENSE
README.md
```

No wrangler secrets, checkout, payments, or the full www app are published here.
