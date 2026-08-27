import { afterEach, describe, expect, it, vi } from "vitest";
import {
	classifyLivePage,
	extractAvailabilityDates,
	isTickadooNavigableUrl,
	preferredAvailabilityDate,
	publishLivePageIntent,
	resolveLivePageNavigation,
	WEBMCP_LIVE_PAGE_EVENT,
} from "./webmcp-live-page";

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("classifyLivePage", () => {
	it("classifies home, search, city, product and book surfaces", () => {
		expect(classifyLivePage("/")).toEqual({ surface: "home" });
		expect(classifyLivePage("/fr")).toEqual({ surface: "home" });
		expect(classifyLivePage("/search")).toEqual({ surface: "search" });
		expect(classifyLivePage("/de/search")).toEqual({ surface: "search" });
		expect(classifyLivePage("/london")).toEqual({ surface: "city", city: "london" });
		expect(classifyLivePage("/london/today")).toEqual({ surface: "city", city: "london" });
		expect(classifyLivePage("/london/theatres")).toEqual({ surface: "city", city: "london" });
		expect(classifyLivePage("/london/the-lion-king-tickets")).toEqual({
			surface: "product",
			city: "london",
			slug: "the-lion-king-tickets",
		});
		expect(classifyLivePage("/london/tickets/london-theatre-tickets")).toEqual({
			surface: "city",
			city: "london",
		});
		expect(classifyLivePage("/book/london/the-lion-king-tickets/2026-09-05")).toEqual({
			surface: "book",
			city: "london",
			slug: "the-lion-king-tickets",
			date: "2026-09-05",
		});
	});

	it("never treats checkout or cart as a live listing surface", () => {
		expect(classifyLivePage("/book/checkout")).toEqual({ surface: "checkout" });
		expect(classifyLivePage("/book/cart")).toEqual({ surface: "checkout" });
		expect(classifyLivePage("/fr/book/confirmation")).toEqual({ surface: "checkout" });
	});
});

describe("resolveLivePageNavigation", () => {
	it("updates search UI on search, home and city pages", () => {
		expect(
			resolveLivePageNavigation("/search", { kind: "search", query: "lion king", city: "london" }),
		).toEqual({
			type: "search",
			q: "lion king",
			city: "london",
		});
		expect(resolveLivePageNavigation("/", { kind: "search", query: "west end" })).toEqual({
			type: "search",
			q: "west end",
		});
		expect(resolveLivePageNavigation("/london", { kind: "search", query: "hamilton" })).toEqual({
			type: "search",
			q: "hamilton",
			city: "london",
		});
	});

	it("does not steal product, book or checkout pages for search or tonight", () => {
		expect(
			resolveLivePageNavigation("/london/the-lion-king-tickets", { kind: "search", query: "hamilton" }),
		).toEqual({ type: "none" });
		expect(resolveLivePageNavigation("/book/checkout", { kind: "search", query: "hamilton" })).toEqual({
			type: "none",
		});
		expect(
			resolveLivePageNavigation("/london/the-lion-king-tickets", { kind: "tonight", city: "london" }),
		).toEqual({ type: "none" });
		expect(
			resolveLivePageNavigation("/book/london/the-lion-king-tickets/2026-09-05", {
				kind: "tonight",
				city: "london",
			}),
		).toEqual({ type: "none" });
	});

	it("opens the city today listing when tonight runs on city, home or search", () => {
		expect(resolveLivePageNavigation("/london", { kind: "tonight", city: "london" })).toEqual({
			type: "cityToday",
			city: "london",
		});
		expect(resolveLivePageNavigation("/", { kind: "tonight", city: "london" })).toEqual({
			type: "cityToday",
			city: "london",
		});
		expect(resolveLivePageNavigation("/search", { kind: "tonight", city: "london" })).toEqual({
			type: "cityToday",
			city: "london",
		});
		expect(
			resolveLivePageNavigation("/london/tickets/london-theatre-tickets", {
				kind: "tonight",
				city: "london",
			}),
		).toEqual({
			type: "cityToday",
			city: "london",
		});
	});

	it("selects dates on product and booking calendars only", () => {
		const availability = {
			kind: "availability" as const,
			dateFrom: "2026-09-05",
			dateTo: "2026-09-06",
			dates: ["2026-09-05"],
		};
		expect(resolveLivePageNavigation("/london/the-lion-king-tickets", availability)).toEqual({
			type: "productDates",
			city: "london",
			slug: "the-lion-king-tickets",
			from: "2026-09-05",
			to: "2026-09-06",
		});
		expect(resolveLivePageNavigation("/book/london/the-lion-king-tickets/2026-09-01", availability)).toEqual({
			type: "bookDate",
			city: "london",
			slug: "the-lion-king-tickets",
			date: "2026-09-05",
		});
		expect(resolveLivePageNavigation("/search", availability)).toEqual({ type: "none" });
		expect(resolveLivePageNavigation("/book/checkout", availability)).toEqual({ type: "none" });
	});
});

describe("extractAvailabilityDates", () => {
	it("prefers the requested date and also reads MCP slots", () => {
		expect(
			extractAvailabilityDates(
				{ structuredContent: { slots: [{ date: "2026-09-08", price: { amount: 4900 } }] } },
				{ date: "2026-09-05", product_id: "Headout-1" },
			),
		).toEqual(["2026-09-05", "2026-09-08"]);
	});

	it("uses the first requested date for highlight", () => {
		expect(
			preferredAvailabilityDate({
				kind: "availability",
				dateFrom: "2026-09-05",
				dates: ["2026-09-08"],
			}),
		).toBe("2026-09-05");
	});
});

describe("isTickadooNavigableUrl", () => {
	it("allows product, search, city, tonight and booking-date pages", () => {
		expect(isTickadooNavigableUrl("https://www.tickadoo.com/london/the-lion-king-tickets")).toBe(true);
		expect(isTickadooNavigableUrl("https://www.tickadoo.com/fr/london/hamilton")).toBe(true);
		expect(isTickadooNavigableUrl("https://tickadoo.com/search")).toBe(true);
		expect(isTickadooNavigableUrl("https://www.tickadoo.com/london")).toBe(true);
		expect(isTickadooNavigableUrl("https://www.tickadoo.com/london/today")).toBe(true);
		expect(
			isTickadooNavigableUrl("https://www.tickadoo.com/book/london/the-lion-king-tickets/2026-09-05"),
		).toBe(true);
	});

	it("rejects checkout, account, cart and off-origin URLs", () => {
		expect(isTickadooNavigableUrl("https://www.tickadoo.com/book/checkout")).toBe(false);
		expect(isTickadooNavigableUrl("https://www.tickadoo.com/account")).toBe(false);
		expect(isTickadooNavigableUrl("https://www.tickadoo.com/book/cart")).toBe(false);
		expect(isTickadooNavigableUrl("https://www.tickadoo.com/cart")).toBe(false);
		expect(isTickadooNavigableUrl("https://www.tickadoo.com/login")).toBe(false);
		expect(isTickadooNavigableUrl("https://evil.com/london/x")).toBe(false);
		expect(isTickadooNavigableUrl("http://www.tickadoo.com/london/x")).toBe(false);
		expect(isTickadooNavigableUrl("https://www.tickadoo.com/")).toBe(false);
	});
});

describe("publishLivePageIntent", () => {
	it("is a no-op when dispatchEvent is missing", () => {
		vi.stubGlobal("window", { location: { pathname: "/search" } });
		expect(() => publishLivePageIntent({ kind: "search", query: "lion king" })).not.toThrow();
	});

	it("dispatches a window event agents and the page share", () => {
		const dispatchEvent = vi.fn();
		vi.stubGlobal("window", { dispatchEvent });
		publishLivePageIntent({ kind: "tonight", city: "london" });
		expect(dispatchEvent).toHaveBeenCalledTimes(1);
		const event = dispatchEvent.mock.calls[0][0] as CustomEvent;
		expect(event.type).toBe(WEBMCP_LIVE_PAGE_EVENT);
		expect(event.detail).toEqual({ kind: "tonight", city: "london" });
	});
});
