// WebMCP integration — exposes a subset of tickadoo's MCP tools to AI
// agents that run in the browser. Spec: https://webmachinelearning.github.io/webmcp/.
// Falls back to a no-op when the API isn't present. Origin-trial header
// plumbing: `applyWebMcpOriginTrial` in `webmcp-origin-trial.ts`.

import { extractAvailabilityDates, isTickadooNavigableUrl, publishLivePageIntent } from "./webmcp-live-page";
import { withPageContext } from "./webmcp-page-context";

type WebMcpTool = {
	name: string;
	description: string;
	inputSchema: object;
	annotations?: {
		readOnlyHint?: boolean;
		untrustedContentHint?: boolean;
	};
	execute: (input: unknown) => Promise<unknown>;
};

type WebMcpRegistrationContext = {
	registerTool: (tool: WebMcpTool, options?: { signal?: AbortSignal }) => Promise<void> | void;
};

type LegacyWebMcpContext = {
	provideContext: (ctx: { tools: WebMcpTool[] }) => void;
};

declare global {
	interface Document {
		modelContext?: WebMcpRegistrationContext;
	}

	interface Navigator {
		modelContext?: WebMcpRegistrationContext | LegacyWebMcpContext;
	}
}

const MCP_URL = "https://mcp.tickadoo.com/mcp";

type JsonRpcResponse = {
	jsonrpc?: "2.0";
	id?: string | number | null;
	result?: unknown;
	error?: { code?: number; message?: string; data?: unknown };
};

export async function callMcp(method: string, params: Record<string, unknown>): Promise<unknown> {
	const res = await fetch(MCP_URL, {
		method: "POST",
		headers: { "Content-Type": "application/json", Accept: "application/json" },
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: crypto.randomUUID(),
			method: "tools/call",
			params: { name: method, arguments: params },
		}),
	});
	if (!res.ok) throw new Error(`MCP ${method} failed: ${res.status}`);
	// JSON-RPC errors come back as HTTP 200 with `{ error: ... }`. Surface them
	// as a thrown Error (so the agent sees a rejected promise) and unwrap to
	// `result` so callers get the tool payload, not the envelope.
	const body = (await res.json()) as JsonRpcResponse;
	if (body.error) {
		throw new Error(`MCP ${method} failed: ${body.error.message ?? "unknown error"}`);
	}
	return body.result;
}

const SEARCH_INPUT_SCHEMA = {
	type: "object",
	required: ["query"],
	properties: {
		query: {
			type: "string",
			description:
				"Free-text search. West End / Lion King buyer path: 'The Lion King', 'West End tonight', 'Lion King London'.",
		},
		city: { type: "string", description: "City slug (optional), e.g. london, new-york, paris" },
		limit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
	},
} as const;

async function searchExperiences(input: unknown): Promise<unknown> {
	const args = withPageContext(input);
	const result = await callMcp("search_experiences", args);
	const query = typeof args.query === "string" ? args.query.trim() : "";
	if (query) {
		const city = typeof args.city === "string" && args.city.trim() !== "" ? args.city.trim() : undefined;
		publishLivePageIntent({ kind: "search", query, city });
	}
	return result;
}

async function getExperienceDetails(input: unknown): Promise<unknown> {
	const args = withPageContext(input);
	if (args.product_id == null && typeof args.productId === "string") {
		args.product_id = args.productId;
		delete args.productId;
	}
	const hasProductId = typeof args.product_id === "string" && args.product_id.trim() !== "";
	const hasSlug = typeof args.slug === "string" && args.slug.trim() !== "";
	if (!hasProductId && !hasSlug) {
		throw new Error("get_experience_details requires product_id or slug");
	}
	return callMcp("get_experience_details", args);
}

async function whatsOnTonight(input: unknown): Promise<unknown> {
	const args = withPageContext(input);
	if (typeof args.city !== "string" || args.city.trim() === "") {
		throw new Error("whats_on_tonight requires city (or run it on a city/product page)");
	}
	const { query: _query, ...mcpArgs } = args;
	const result = await callMcp("whats_on_tonight", mcpArgs);
	publishLivePageIntent({ kind: "tonight", city: args.city.trim() });
	return result;
}

/**
 * Accept www/calendar aliases (`productId`, `date`) so in-page agents can
 * pass the same fields the site already uses. Forwards to Howard MCP
 * `get_availability` — live supplier dates and prices, no new backend.
 */
export function normalizeAvailabilityArgs(input: unknown): Record<string, unknown> {
	if (input == null || typeof input !== "object") {
		throw new Error("get_availability requires product_id (from search) or slug + city_slug");
	}
	const raw = input as Record<string, unknown>;
	const args = { ...raw };
	if (args.product_id == null && typeof args.productId === "string") {
		args.product_id = args.productId;
	}
	if (args.date_from == null && typeof args.date === "string") {
		args.date_from = args.date;
	}
	delete args.productId;
	delete args.date;
	const hasProductId = typeof args.product_id === "string" && args.product_id.trim() !== "";
	const hasSlug = typeof args.slug === "string" && args.slug.trim() !== "";
	if (!hasProductId && !hasSlug) {
		throw new Error("get_availability requires product_id (from search) or slug + city_slug");
	}
	return args;
}

async function getAvailability(input: unknown): Promise<unknown> {
	const args = normalizeAvailabilityArgs(input);
	const result = await callMcp("get_availability", args);
	publishLivePageIntent({
		kind: "availability",
		dateFrom: typeof args.date_from === "string" ? args.date_from : undefined,
		dateTo: typeof args.date_to === "string" ? args.date_to : undefined,
		dates: extractAvailabilityDates(result, args),
	});
	return result;
}

export const TOOLS: WebMcpTool[] = [
	{
		name: "tickadoo_search",
		description:
			"Search tickadoo's catalogue of theatre, tours, attractions and experiences across 700+ cities.",
		inputSchema: SEARCH_INPUT_SCHEMA,
		annotations: { readOnlyHint: true, untrustedContentHint: true },
		execute: searchExperiences,
	},
	{
		name: "search_events",
		description:
			"Search tickadoo for theatre and experiences. West End / Lion King queries update the visible search or London listing when those pages are open. Returns product_id for get_availability. Does not book or take payment.",
		inputSchema: SEARCH_INPUT_SCHEMA,
		annotations: { readOnlyHint: true, untrustedContentHint: true },
		execute: searchExperiences,
	},
	{
		name: "get_experience_details",
		description:
			"Get richer product, venue and booking fields for one experience. Pass product_id from search_events. Does not book or take payment.",
		inputSchema: {
			type: "object",
			properties: {
				product_id: { type: "string", description: "Stable product_id from search_events." },
				productId: { type: "string", description: "Alias for product_id." },
				slug: { type: "string", description: "Product slug when product_id is unavailable." },
			},
		},
		annotations: { readOnlyHint: true, untrustedContentHint: true },
		execute: getExperienceDetails,
	},
	{
		name: "whats_on_tonight",
		description:
			"What is on tonight. West End / Lion King infers London. On home, search or a London city listing, opens /london/today. Confirm with get_availability. Does not book or take payment.",
		inputSchema: {
			type: "object",
			properties: {
				city: {
					type: "string",
					description: "City slug, e.g. london. Inferred from the page, or from West End / Lion King.",
				},
				query: {
					type: "string",
					description:
						"Optional hint such as West End or Lion King. Used to infer London when city is omitted.",
				},
				category: { type: "string", description: "Optional category slug to narrow results." },
			},
		},
		annotations: { readOnlyHint: true, untrustedContentHint: true },
		execute: whatsOnTonight,
	},
	{
		name: "tickadoo_cities",
		description: "List the cities where tickadoo has bookable experiences.",
		inputSchema: { type: "object", properties: {} },
		annotations: { readOnlyHint: true, untrustedContentHint: true },
		execute: () => callMcp("list_cities", {}),
	},
	{
		name: "get_availability",
		description:
			"Get live dates and prices for one product (Lion King: slug the-lion-king-tickets, city london). When that product or booking calendar is on screen, the date is highlighted or selected. Does not place an order or take payment. Checkout stays a human click.",
		inputSchema: {
			type: "object",
			properties: {
				product_id: {
					type: "string",
					description: "Stable product_id from search_events / tickadoo_search. Preferred.",
				},
				productId: {
					type: "string",
					description: "Alias for product_id (www calendar naming).",
				},
				slug: {
					type: "string",
					description: "Product slug. Use with city_slug when product_id is unavailable.",
				},
				city_slug: {
					type: "string",
					description: "City slug required when slug is used.",
				},
				date_from: {
					type: "string",
					description: "Start date YYYY-MM-DD. Defaults to today.",
				},
				date_to: {
					type: "string",
					description: "End date YYYY-MM-DD. Defaults to 14 days after date_from.",
				},
				date: {
					type: "string",
					description: "Alias for date_from when checking a single day.",
				},
				party_size: {
					type: "integer",
					minimum: 1,
					description: "Number of guests. Default 2.",
				},
			},
		},
		annotations: { readOnlyHint: true, untrustedContentHint: true },
		execute: getAvailability,
	},
	{
		name: "tickadoo_open_product",
		description:
			"Navigate the current tab to a tickadoo product, search, city listing, or booking-date page. Does not open checkout, cart, account, or payment. Checkout stays a human click.",
		inputSchema: {
			type: "object",
			required: ["url"],
			properties: { url: { type: "string", description: "Absolute tickadoo.com product URL" } },
		},
		annotations: { readOnlyHint: true, untrustedContentHint: false },
		execute: async (input) => {
			const { url } = input as { url: string };
			if (!isTickadooNavigableUrl(url)) {
				throw new Error("URL must be a tickadoo.com product, search, city listing, or booking-date page");
			}
			window.location.href = url;
			return { ok: true };
		},
	},
];

let activeRegistration: AbortController | undefined;

function registerTools(context: WebMcpRegistrationContext): void {
	activeRegistration?.abort();
	const controller = new AbortController();
	activeRegistration = controller;

	for (const tool of TOOLS) {
		try {
			const registration = context.registerTool(tool, { signal: controller.signal });
			void Promise.resolve(registration).catch((err: unknown) => {
				if (!controller.signal.aborted) console.warn(`[webmcp] registerTool failed: ${tool.name}`, err);
			});
		} catch (err) {
			console.warn(`[webmcp] registerTool failed: ${tool.name}`, err);
		}
	}
}

export function registerWebMcp(): void {
	// Prefer document.modelContext.registerTool (current WebMCP API). Keep
	// navigator.modelContext for lab images that still expose the older shape.
	if (typeof document !== "undefined" && document.modelContext?.registerTool) {
		registerTools(document.modelContext);
		return;
	}

	// Cloudflare Browser Run labs currently expose the per-tool API on
	// navigator while Chrome rolls it onto document. Support that beta shape
	// explicitly so labs exercise the same tools users will receive.
	if (
		typeof navigator !== "undefined" &&
		navigator.modelContext &&
		"registerTool" in navigator.modelContext &&
		typeof navigator.modelContext.registerTool === "function"
	) {
		registerTools(navigator.modelContext);
		return;
	}

	if (
		typeof navigator !== "undefined" &&
		navigator.modelContext &&
		"provideContext" in navigator.modelContext &&
		typeof navigator.modelContext.provideContext === "function"
	) {
		try {
			navigator.modelContext.provideContext({ tools: TOOLS });
		} catch (err) {
			console.warn("[webmcp] legacy provideContext failed", err);
		}
	}
}
