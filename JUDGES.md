# WebMCP on www.tickadoo.com: West End / Lion King buyer path

Official entry: [frontend#2935](https://github.com/tickadoo/frontend/pull/2935). This is for more bookings, not a prize. The demo is a real buyer on **www.tickadoo.com**.

Agent and human share one live tab. Tools call `https://mcp.tickadoo.com/mcp`. There is no payment tool. Checkout is a visible human click.

## Demo story

A buyer wants West End tickets, often The Lion King at the Lyceum.

1. Open ChatGPT's in-app browser on one of these pages:
   - `https://www.tickadoo.com/london`
   - `https://www.tickadoo.com/search`
   - `https://www.tickadoo.com/london/the-lion-king-tickets`
2. Ask the model to use the page tools. Watch the **open tab**, not only JSON.

Example prompts:

- "What's on in the West End tonight?"
- "Search for The Lion King in London."
- "Check availability for The Lion King this weekend. Highlight the date on the calendar. Do not pay."
- "Open the Lion King page so I can review checkout myself."

What the human should see:

- Search or West End tonight updates `/search?q=...&city=london` or `/london/today`.
- Availability on the Lion King product or booking calendar highlights or selects the date. The PDP does not auto-jump to `/book`.
- Confirm is the on-page Book / checkout click. The agent never pays.

## Pre-existing vs this PR

Already on the branch:

- `callMcp` to `https://mcp.tickadoo.com/mcp`
- Tools: `search_events`, `tickadoo_search`, `get_availability`, `get_experience_details`, `whats_on_tonight`, `tickadoo_cities`, `tickadoo_open_product`
- Locale and page context. Origin-trial placeholder.
- No payment tool. No BT/TUK remotes. Not waiting on howard#4838.

This PR adds:

- Agent and human share the live listing and calendar
- West End / Lion King infers London when city is omitted
- This buyer-path note

## SEO

No page coverage, robots, canonical, sitemap, or structured-data changes.
