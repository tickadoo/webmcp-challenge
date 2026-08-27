import { describe, expect, it } from "vitest";
import {
	citySlugFromPath,
	inferBuyerCity,
	pageLanguage,
	pageLocale,
	withPageContext,
} from "./webmcp-page-context";

describe("page locale and language", () => {
	it("treats unprefixed English routes as en", () => {
		expect(pageLocale("/london/hamilton")).toBe("en");
		expect(pageLanguage("/london/hamilton")).toBe("en");
	});

	it("maps prefixed locales through LOCALE_MAP", () => {
		expect(pageLocale("/fr/paris/moulin-rouge")).toBe("fr");
		expect(pageLanguage("/fr/paris/moulin-rouge")).toBe("fr");
		expect(pageLanguage("/es-mx/mexico-city")).toBe("es-MX");
		expect(pageLanguage("/zh-hant-hk/hong-kong")).toBe("zh-Hant-HK");
	});
});

describe("citySlugFromPath", () => {
	it("reads city hubs, products, venues and book routes", () => {
		expect(citySlugFromPath("/london")).toBe("london");
		expect(citySlugFromPath("/london/hamilton")).toBe("london");
		expect(citySlugFromPath("/fr/london/theatres")).toBe("london");
		expect(citySlugFromPath("/venues/london/lyceum-theatre")).toBe("london");
		expect(citySlugFromPath("/book/london/hamilton")).toBe("london");
		expect(citySlugFromPath("/de/book/berlin/some-show")).toBe("berlin");
	});

	it("ignores reserved non-city routes", () => {
		expect(citySlugFromPath("/")).toBeUndefined();
		expect(citySlugFromPath("/search")).toBeUndefined();
		expect(citySlugFromPath("/fr/search")).toBeUndefined();
		expect(citySlugFromPath("/book/checkout")).toBeUndefined();
	});
});

describe("withPageContext", () => {
	it("fills language and city from the current path when omitted", () => {
		expect(withPageContext({ query: "theatre" }, "/fr/london")).toEqual({
			query: "theatre",
			language: "fr",
			city: "london",
		});
	});

	it("does not override an explicit language or city", () => {
		expect(withPageContext({ language: "de", city: "berlin" }, "/fr/london")).toEqual({
			language: "de",
			city: "berlin",
		});
	});

	it("infers London for the West End / Lion King buyer path on home", () => {
		expect(withPageContext({ query: "The Lion King" }, "/")).toEqual({
			query: "The Lion King",
			language: "en",
			city: "london",
		});
		expect(withPageContext({ query: "West End tonight" }, "/search")).toEqual({
			query: "West End tonight",
			language: "en",
			city: "london",
		});
	});
});

describe("inferBuyerCity", () => {
	it("maps West End aliases to london and keeps an explicit other city", () => {
		expect(inferBuyerCity({ city: "west-end" })).toEqual({ city: "london" });
		expect(inferBuyerCity({ query: "Lion King" })).toEqual({ query: "Lion King", city: "london" });
		expect(inferBuyerCity({ query: "Lion King", city: "new-york" })).toEqual({
			query: "Lion King",
			city: "new-york",
		});
	});
});
