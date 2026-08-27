import { LOCALE_MAP, SUPPORTED_LOCALES } from "@tickadoo/shared/locales/supported";

const SUPPORTED_LOCALE_SET = new Set<string>(SUPPORTED_LOCALES);

export const NON_CITY_SEGMENTS = new Set([
	"account",
	"affiliates",
	"blogs-and-news",
	"book",
	"broadway",
	"cart",
	"chat",
	"checkout",
	"collections",
	"confirmation",
	"contact",
	"countries",
	"curated",
	"experiences",
	"gift-vouchers",
	"login",
	"membership",
	"password-reset",
	"privacy",
	"recovery",
	"reset-password",
	"search",
	"signup",
	"terms",
	"trip",
	"unsubscribe",
	"venues",
	"verify-email",
	"vouchers",
	"ypo",
]);

export function pageLocale(pathname: string): string {
	const first = pathname.split("/").filter(Boolean)[0];
	return first && SUPPORTED_LOCALE_SET.has(first) ? first : "en";
}

/** BCP-47 code Howard MCP `language` fields expect. */
export function pageLanguage(pathname: string): string {
	const locale = pageLocale(pathname);
	if (locale === "en") return "en";
	return LOCALE_MAP[locale] ?? locale;
}

export function citySlugFromPath(pathname: string): string | undefined {
	const segments = pathname.split("/").filter(Boolean);
	let index = 0;
	if (segments[0] && SUPPORTED_LOCALE_SET.has(segments[0])) index = 1;
	if (segments[index] === "book" || segments[index] === "venues") {
		const city = segments[index + 1];
		return city && !NON_CITY_SEGMENTS.has(city) ? city : undefined;
	}
	const city = segments[index];
	if (!city || NON_CITY_SEGMENTS.has(city)) return undefined;
	return city;
}

const WEST_END_ALIAS_CITIES = new Set(["west-end", "westend", "west_end", "theatreland"]);
const WEST_END_HINT = /west[\s-]?end|lion[\s-]?king|lyceum|theatreland|london[\s-]?theatre/i;

function cityFromArgs(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const city = value.trim().toLowerCase();
	return city === "" ? undefined : city;
}

function westEndHaystack(args: Record<string, unknown>): string {
	return [args.query, args.category, args.city, args.city_slug]
		.filter((value): value is string => typeof value === "string")
		.join(" ");
}

/**
 * West End / Lion King buyer path on www.tickadoo.com is London.
 * Do not override an explicit non-alias city (e.g. new-york on that hub).
 */
export function inferBuyerCity(args: Record<string, unknown>): Record<string, unknown> {
	const city = cityFromArgs(args.city);
	if (city && WEST_END_ALIAS_CITIES.has(city)) {
		return { ...args, city: "london" };
	}
	if (city) return args;
	if (WEST_END_HINT.test(westEndHaystack(args))) {
		return { ...args, city: "london" };
	}
	return args;
}

export function withPageContext(
	input: unknown,
	pathname = typeof window === "undefined" ? "/" : window.location.pathname,
): Record<string, unknown> {
	const args = input && typeof input === "object" ? { ...(input as Record<string, unknown>) } : {};
	if (typeof args.language !== "string" || args.language.trim() === "") {
		args.language = pageLanguage(pathname);
	}
	if (args.city == null) {
		const city = citySlugFromPath(pathname);
		if (city) args.city = city;
	}
	return inferBuyerCity(args);
}
