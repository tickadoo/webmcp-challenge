import { afterEach, describe, expect, it, vi } from "vitest";
import { callMcp, normalizeAvailabilityArgs, registerWebMcp, TOOLS } from "./webmcp";
import { WEBMCP_LIVE_PAGE_EVENT } from "./webmcp-live-page";

function rpcCallBody(fetchMock: ReturnType<typeof vi.fn>): {
	params: { name: string; arguments: Record<string, unknown> };
} {
	const init = fetchMock.mock.calls[0]?.[1] as { body?: string } | undefined;
	if (!init?.body) throw new Error("fetch was not called with a JSON body");
	return JSON.parse(init.body) as { params: { name: string; arguments: Record<string, unknown> } };
}

function livePageDetails(dispatch: ReturnType<typeof vi.spyOn>): unknown[] {
	return dispatch.mock.calls
		.map((call) => call[0] as Event | undefined)
		.filter((event): event is CustomEvent => event != null && event.type === WEBMCP_LIVE_PAGE_EVENT)
		.map((event) => event.detail);
}

const PUBLISHED_TOOL_NAMES = [
	"tickadoo_search",
	"search_events",
	"get_experience_details",
	"whats_on_tonight",
	"tickadoo_cities",
	"get_availability",
	"tickadoo_open_product",
] as const;

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("registerWebMcp", () => {
	it("is a no-op when no modelContext API is present", () => {
		vi.stubGlobal("document", {});
		vi.stubGlobal("navigator", {});
		expect(() => registerWebMcp()).not.toThrow();
	});

	it("is a no-op when modelContext methods are not callable", () => {
		vi.stubGlobal("document", {});
		vi.stubGlobal("navigator", {
			modelContext: { registerTool: undefined, provideContext: undefined },
		});
		expect(() => registerWebMcp()).not.toThrow();
	});

	it("registers each tool with the current document API", () => {
		const registerTool = vi.fn();
		vi.stubGlobal("document", { modelContext: { registerTool } });

		registerWebMcp();

		expect(registerTool).toHaveBeenCalledTimes(PUBLISHED_TOOL_NAMES.length);
		expect(registerTool.mock.calls.map(([tool]) => tool.name)).toEqual([...PUBLISHED_TOOL_NAMES]);
		for (const [, options] of registerTool.mock.calls) {
			expect(options.signal).toBeInstanceOf(AbortSignal);
		}
	});

	it("aborts the previous registration before registering again", () => {
		const signals: AbortSignal[] = [];
		const registerTool = vi.fn((_tool, options: { signal: AbortSignal }) => {
			signals.push(options.signal);
		});
		vi.stubGlobal("document", { modelContext: { registerTool } });

		registerWebMcp();
		registerWebMcp();

		expect(signals[0].aborted).toBe(true);
		expect(signals[PUBLISHED_TOOL_NAMES.length].aborted).toBe(false);
	});

	it("falls back to the legacy navigator API", () => {
		vi.stubGlobal("document", {});
		const provideContext = vi.fn();
		vi.stubGlobal("navigator", { modelContext: { provideContext } });

		registerWebMcp();

		expect(provideContext).toHaveBeenCalledTimes(1);
		const arg = provideContext.mock.calls[0][0] as { tools: { name: string }[] };
		expect(arg.tools.map((t) => t.name)).toEqual([...PUBLISHED_TOOL_NAMES]);
	});

	it("supports Cloudflare labs exposing registerTool on navigator", () => {
		vi.stubGlobal("document", {});
		const registerTool = vi.fn();
		vi.stubGlobal("navigator", { modelContext: { registerTool } });

		registerWebMcp();

		expect(registerTool).toHaveBeenCalledTimes(PUBLISHED_TOOL_NAMES.length);
		expect(registerTool.mock.calls.map(([tool]) => tool.name)).toEqual([...PUBLISHED_TOOL_NAMES]);
		for (const [, options] of registerTool.mock.calls) {
			expect(options.signal).toBeInstanceOf(AbortSignal);
		}
	});

	it("swallows current registration failures so hydration cannot break", () => {
		const registerTool = vi.fn(() => {
			throw new Error("boom");
		});
		vi.stubGlobal("document", { modelContext: { registerTool } });
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

		expect(() => registerWebMcp()).not.toThrow();
		expect(warn).toHaveBeenCalledTimes(PUBLISHED_TOOL_NAMES.length);
	});
});

describe("WebMCP tool policy", () => {
	it("marks every published tool read-only", () => {
		expect(TOOLS.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
	});

	it("does not expose a tool that completes payment or checkout", () => {
		expect(TOOLS.map((tool) => tool.name)).not.toEqual(
			expect.arrayContaining([expect.stringMatching(/pay|checkout|purchase|complete_order|place_order/i)]),
		);
	});

	it("keeps the live tickadoo_search tool alongside the search_events alias", () => {
		expect(TOOLS.filter((tool) => tool.name === "tickadoo_search")).toHaveLength(1);
		expect(TOOLS.filter((tool) => tool.name === "search_events")).toHaveLength(1);
	});
});

describe("callMcp", () => {
	it("unwraps the JSON-RPC `result` payload", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(
				async () =>
					new Response(JSON.stringify({ jsonrpc: "2.0", id: "x", result: { hits: 3 } }), {
						status: 200,
						headers: { "content-type": "application/json" },
					}),
			),
		);
		await expect(callMcp("search", { query: "hamilton" })).resolves.toEqual({ hits: 3 });
	});

	it("rejects when the JSON-RPC envelope reports an error (HTTP 200)", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(
				async () =>
					new Response(
						JSON.stringify({
							jsonrpc: "2.0",
							id: "x",
							error: { code: -32602, message: "invalid params" },
						}),
						{ status: 200, headers: { "content-type": "application/json" } },
					),
			),
		);
		await expect(callMcp("search", {})).rejects.toThrow(/invalid params/);
	});

	it("rejects on non-2xx HTTP status", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("err", { status: 500 })),
		);
		await expect(callMcp("search", {})).rejects.toThrow(/500/);
	});
});

describe("search_events tool", () => {
	const tool = TOOLS.find((t) => t.name === "search_events");
	if (!tool) throw new Error("search_events tool missing");

	it("forwards to MCP search_experiences and publishes a live-page search intent", async () => {
		const fetchMock = vi.fn(
			async () =>
				new Response(JSON.stringify({ jsonrpc: "2.0", id: "x", result: { results: [] } }), {
					status: 200,
					headers: { "content-type": "application/json" },
				}),
		);
		vi.stubGlobal("fetch", fetchMock);
		const dispatch = vi.spyOn(window, "dispatchEvent");

		await expect(tool.execute({ query: "london theatre", city: "london", limit: 5 })).resolves.toEqual({
			results: [],
		});

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const body = rpcCallBody(fetchMock);
		expect(body.params.name).toBe("search_experiences");
		expect(body.params.arguments).toEqual({
			query: "london theatre",
			city: "london",
			limit: 5,
			language: "en",
		});
		expect(livePageDetails(dispatch)).toEqual([{ kind: "search", query: "london theatre", city: "london" }]);
	});

	it("scopes a Lion King query on home to the London search UI", async () => {
		const fetchMock = vi.fn(
			async () =>
				new Response(JSON.stringify({ jsonrpc: "2.0", id: "x", result: { results: [] } }), {
					status: 200,
					headers: { "content-type": "application/json" },
				}),
		);
		vi.stubGlobal("window", {
			location: { pathname: "/" },
			dispatchEvent: window.dispatchEvent.bind(window),
		});
		vi.stubGlobal("fetch", fetchMock);
		const dispatch = vi.spyOn(window, "dispatchEvent");

		await expect(tool.execute({ query: "The Lion King" })).resolves.toEqual({ results: [] });
		expect(rpcCallBody(fetchMock).params.arguments).toMatchObject({
			query: "The Lion King",
			city: "london",
		});
		expect(livePageDetails(dispatch)).toEqual([{ kind: "search", query: "The Lion King", city: "london" }]);
	});
});

describe("get_experience_details tool", () => {
	const tool = TOOLS.find((t) => t.name === "get_experience_details");
	if (!tool) throw new Error("get_experience_details tool missing");

	it("forwards to MCP get_experience_details", async () => {
		const fetchMock = vi.fn(
			async () =>
				new Response(JSON.stringify({ jsonrpc: "2.0", id: "x", result: { name: "Hamilton" } }), {
					status: 200,
					headers: { "content-type": "application/json" },
				}),
		);
		vi.stubGlobal("fetch", fetchMock);

		await expect(tool.execute({ productId: "Headout-1" })).resolves.toEqual({ name: "Hamilton" });
		const body = rpcCallBody(fetchMock);
		expect(body.params.name).toBe("get_experience_details");
		expect(body.params.arguments).toEqual({ product_id: "Headout-1", language: "en" });
	});
});

describe("whats_on_tonight tool", () => {
	const tool = TOOLS.find((t) => t.name === "whats_on_tonight");
	if (!tool) throw new Error("whats_on_tonight tool missing");

	it("requires a city when the page is not a city route", async () => {
		vi.stubGlobal("window", { location: { pathname: "/search" } });
		await expect(tool.execute({})).rejects.toThrow(/city/);
	});

	it("infers London from a West End query so the city page can update", async () => {
		const fetchMock = vi.fn(
			async () =>
				new Response(JSON.stringify({ jsonrpc: "2.0", id: "x", result: { results: [] } }), {
					status: 200,
					headers: { "content-type": "application/json" },
				}),
		);
		vi.stubGlobal("window", { location: { pathname: "/" }, dispatchEvent: vi.fn() });
		vi.stubGlobal("fetch", fetchMock);

		await expect(tool.execute({ query: "West End tonight" })).resolves.toEqual({ results: [] });
		const body = rpcCallBody(fetchMock);
		expect(body.params.name).toBe("whats_on_tonight");
		expect(body.params.arguments).toMatchObject({ city: "london", language: "en" });
		expect(body.params.arguments).not.toHaveProperty("query");
	});

	it("forwards to MCP and publishes a tonight intent", async () => {
		const fetchMock = vi.fn(
			async () =>
				new Response(JSON.stringify({ jsonrpc: "2.0", id: "x", result: { results: [] } }), {
					status: 200,
					headers: { "content-type": "application/json" },
				}),
		);
		vi.stubGlobal("fetch", fetchMock);
		const dispatch = vi.spyOn(window, "dispatchEvent");

		await expect(tool.execute({ city: "london" })).resolves.toEqual({ results: [] });
		expect(livePageDetails(dispatch)).toEqual([{ kind: "tonight", city: "london" }]);
	});
});

describe("get_availability tool", () => {
	const tool = TOOLS.find((t) => t.name === "get_availability");
	if (!tool) throw new Error("get_availability tool missing");

	it("rejects when neither product_id nor slug is provided", () => {
		expect(() => normalizeAvailabilityArgs({})).toThrow(/product_id/);
		expect(() => normalizeAvailabilityArgs(null)).toThrow(/product_id/);
	});

	it("accepts productId and date aliases used by www calendar calls", () => {
		expect(normalizeAvailabilityArgs({ productId: "Headout-14014", date: "2026-09-01" })).toEqual({
			product_id: "Headout-14014",
			date_from: "2026-09-01",
		});
	});

	it("forwards to MCP get_availability", async () => {
		const fetchMock = vi.fn(
			async () =>
				new Response(
					JSON.stringify({
						jsonrpc: "2.0",
						id: "x",
						result: { structuredContent: { slots: [{ date: "2026-09-01", price: { amount: 4900 } }] } },
					}),
					{ status: 200, headers: { "content-type": "application/json" } },
				),
		);
		vi.stubGlobal("fetch", fetchMock);
		const dispatch = vi.spyOn(window, "dispatchEvent");

		await expect(tool.execute({ productId: "Headout-14014", date: "2026-09-01" })).resolves.toEqual({
			structuredContent: { slots: [{ date: "2026-09-01", price: { amount: 4900 } }] },
		});

		const body = rpcCallBody(fetchMock);
		expect(body.params.name).toBe("get_availability");
		expect(body.params.arguments).toEqual({
			product_id: "Headout-14014",
			date_from: "2026-09-01",
		});
		expect(livePageDetails(dispatch)).toEqual([
			expect.objectContaining({
				kind: "availability",
				dateFrom: "2026-09-01",
				dates: ["2026-09-01"],
			}),
		]);
	});
});

describe("tickadoo_open_product tool", () => {
	const tool = TOOLS.find((t) => t.name === "tickadoo_open_product");
	if (!tool) throw new Error("tickadoo_open_product tool missing");

	it("rejects URLs outside tickadoo.com", async () => {
		await expect(tool.execute({ url: "https://evil.com/x" })).rejects.toThrow(/tickadoo\.com/);
	});

	it("rejects checkout, account and cart so payment stays a human click", async () => {
		await expect(tool.execute({ url: "https://www.tickadoo.com/book/checkout" })).rejects.toThrow(
			/product, search, city listing, or booking-date/,
		);
		await expect(tool.execute({ url: "https://www.tickadoo.com/account" })).rejects.toThrow(/booking-date/);
		await expect(tool.execute({ url: "https://www.tickadoo.com/book/cart" })).rejects.toThrow(/booking-date/);
		await expect(tool.execute({ url: "https://www.tickadoo.com/cart" })).rejects.toThrow(/booking-date/);
	});
});
