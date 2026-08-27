/**
 * Shared live-page intents: WebMCP tools return MCP JSON and also update
 * the visible tickadoo UI the human is looking at. Checkout stays a
 * human click. Nothing here places an order or takes payment.
 */

import { parseDateScope } from "./date-scope";
import { stripLocalePrefix } from "./strip-locale-prefix";
import { NON_CITY_SEGMENTS } from "./webmcp-page-context";

export const WEBMCP_LIVE_PAGE_EVENT = "tkd:webmcp-live-page";
export const WEBMCP_CALENDAR_SELECTOR = "[data-tkd-calendar]";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CHECKOUT_SEGMENTS = new Set(["checkout", "cart", "confirmation", "vouchers"]);

const CITY_HUB_SLUGS = new Set([
	"accessible",
	"afternoon",
	"all-day",
	"attractions",
	"best",
	"cinemas",
	"collections",
	"couples",
	"deals",
	"evening",
	"experiences",
	"faq",
	"families",
	"flights",
	"free",
	"gift",
	"guide",
	"guides",
	"hotels",
	"itinerary",
	"last-minute",
	"luxury",
	"morning",
	"museums",
	"new",
	"nightclubs",
	"quick",
	"restaurants",
	"reviews",
	"seasons",
	"stadiums",
	"theatres",
	"things-to-do-map",
	"tickets",
	"tour-operators",
	"whats-on",
]);

export type WebMcpLivePageIntent =
	| { kind: "search"; query: string; city?: string }
	| { kind: "tonight"; city: string }
	| { kind: "availability"; dateFrom?: string; dateTo?: string; dates: string[] };

export type LivePage =
	| { surface: "home" }
	| { surface: "search" }
	| { surface: "city"; city: string }
	| { surface: "product"; city: string; slug: string }
	| { surface: "book"; city: string; slug: string; date?: string }
	| { surface: "checkout" }
	| { surface: "other" };

export type LivePageNavigation =
	| { type: "none" }
	| { type: "search"; q: string; city?: string }
	| { type: "cityToday"; city: string }
	| { type: "productDates"; city: string; slug: string; from: string; to: string }
	| { type: "bookDate"; city: string; slug: string; date: string };

export function isIsoDate(value: unknown): value is string {
	return typeof value === "string" && ISO_DATE.test(value);
}

export function pathSegmentsAfterLocale(pathname: string): string[] {
	return stripLocalePrefix(pathname).split("/").filter(Boolean);
}

function isCityListingSlug(slug: string): boolean {
	return CITY_HUB_SLUGS.has(slug) || parseDateScope(slug) != null;
}

function classifyBook(segments: string[]): LivePage {
	const city = segments[1];
	const slug = segments[2];
	const date = segments[3];
	if (!city || CHECKOUT_SEGMENTS.has(city)) return { surface: "checkout" };
	if (!slug) return { surface: "other" };
	return { surface: "book", city, slug, date: isIsoDate(date) ? date : undefined };
}

function classifyCityOrProduct(segments: string[]): LivePage {
	const [city, slug] = segments;
	if (!city) return { surface: "other" };
	if (!slug) return { surface: "city", city };
	if (city.endsWith("-tickets") || isCityListingSlug(slug)) {
		const hubCity = city.endsWith("-tickets") ? city.slice(0, -"-tickets".length) : city;
		return { surface: "city", city: hubCity || city };
	}
	return { surface: "product", city, slug };
}

export function classifyLivePage(pathname: string): LivePage {
	const segments = pathSegmentsAfterLocale(pathname);
	if (segments.length === 0) return { surface: "home" };
	const head = segments[0];
	if (head === "search") return { surface: "search" };
	if (CHECKOUT_SEGMENTS.has(head)) return { surface: "checkout" };
	if (head === "book") return classifyBook(segments);
	if (!head || NON_CITY_SEGMENTS.has(head)) return { surface: "other" };
	return classifyCityOrProduct(segments);
}

function searchNavigation(
	page: LivePage,
	intent: Extract<WebMcpLivePageIntent, { kind: "search" }>,
): LivePageNavigation {
	if (page.surface === "checkout" || page.surface === "book" || page.surface === "product") {
		return { type: "none" };
	}
	if (page.surface === "search" || page.surface === "home" || page.surface === "city") {
		const city = intent.city ?? (page.surface === "city" ? page.city : undefined);
		return { type: "search", q: intent.query, city };
	}
	return { type: "none" };
}

function tonightNavigation(
	page: LivePage,
	intent: Extract<WebMcpLivePageIntent, { kind: "tonight" }>,
): LivePageNavigation {
	if (page.surface === "checkout" || page.surface === "book" || page.surface === "product") {
		return { type: "none" };
	}
	if (page.surface === "city" || page.surface === "home" || page.surface === "search") {
		return { type: "cityToday", city: intent.city };
	}
	return { type: "none" };
}

function availabilityNavigation(
	page: LivePage,
	intent: Extract<WebMcpLivePageIntent, { kind: "availability" }>,
): LivePageNavigation {
	const date = preferredAvailabilityDate(intent);
	if (!date) return { type: "none" };
	if (page.surface === "product") {
		return {
			type: "productDates",
			city: page.city,
			slug: page.slug,
			from: date,
			to: intent.dateTo && isIsoDate(intent.dateTo) ? intent.dateTo : date,
		};
	}
	if (page.surface === "book") {
		return { type: "bookDate", city: page.city, slug: page.slug, date };
	}
	return { type: "none" };
}

export function preferredAvailabilityDate(
	intent: Extract<WebMcpLivePageIntent, { kind: "availability" }>,
): string | undefined {
	if (isIsoDate(intent.dateFrom)) return intent.dateFrom;
	return intent.dates.find(isIsoDate);
}

export function resolveLivePageNavigation(
	pathname: string,
	intent: WebMcpLivePageIntent,
): LivePageNavigation {
	const page = classifyLivePage(pathname);
	if (intent.kind === "search") return searchNavigation(page, intent);
	if (intent.kind === "tonight") return tonightNavigation(page, intent);
	return availabilityNavigation(page, intent);
}

function pushIso(dates: string[], value: unknown): void {
	if (isIsoDate(value) && !dates.includes(value)) dates.push(value);
}

function collectIsoDates(value: unknown, dates: string[]): void {
	if (isIsoDate(value)) {
		pushIso(dates, value);
		return;
	}
	if (Array.isArray(value)) {
		for (const item of value) collectIsoDates(item, dates);
		return;
	}
	if (value == null || typeof value !== "object") return;
	const rec = value as Record<string, unknown>;
	pushIso(dates, rec.date);
	pushIso(dates, rec.date_from);
	pushIso(dates, rec.date_to);
	if ("slots" in rec) collectIsoDates(rec.slots, dates);
	if ("dates" in rec) collectIsoDates(rec.dates, dates);
	if ("structuredContent" in rec) collectIsoDates(rec.structuredContent, dates);
}

export function extractAvailabilityDates(result: unknown, args: Record<string, unknown>): string[] {
	const dates: string[] = [];
	pushIso(dates, args.date);
	pushIso(dates, args.date_from);
	pushIso(dates, args.date_to);
	collectIsoDates(result, dates);
	return dates;
}

export function publishLivePageIntent(intent: WebMcpLivePageIntent): void {
	if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
	try {
		window.dispatchEvent(new CustomEvent(WEBMCP_LIVE_PAGE_EVENT, { detail: intent }));
	} catch {
		// jsdom stubs and non-DOM hosts skip the visual update; JSON still returns.
	}
}

export function scrollLivePageCalendar(): void {
	if (typeof document === "undefined") return;
	const node = document.querySelector(WEBMCP_CALENDAR_SELECTOR);
	if (node && typeof node.scrollIntoView === "function") {
		node.scrollIntoView({ block: "nearest", behavior: "smooth" });
	}
}

const AGENT_NAVIGABLE_SURFACES = new Set<LivePage["surface"]>(["search", "city", "product", "book"]);

/**
 * Sales-safety gate for tickadoo_open_product. Product, search, city /
 * tonight listings, and booking-date pages only. Checkout, cart, account
 * and payment stay a human click.
 */
export function isTickadooNavigableUrl(url: string): boolean {
	try {
		const parsed = new URL(url);
		if (parsed.protocol !== "https:") return false;
		if (parsed.hostname !== "www.tickadoo.com" && parsed.hostname !== "tickadoo.com") return false;
		return AGENT_NAVIGABLE_SURFACES.has(classifyLivePage(parsed.pathname).surface);
	} catch {
		return false;
	}
}
