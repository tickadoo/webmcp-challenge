import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebMcpLivePageBridge } from "./use-webmcp-live-page";
import { publishLivePageIntent } from "./webmcp-live-page";

const navigate = vi.fn();

vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => navigate,
}));

const originalLocation = window.location;

function setPathname(pathname: string): void {
	Object.defineProperty(window, "location", {
		configurable: true,
		value: { pathname },
	});
}

afterEach(() => {
	cleanup();
	navigate.mockReset();
	Object.defineProperty(window, "location", {
		configurable: true,
		value: originalLocation,
	});
});

describe("WebMcpLivePageBridge", () => {
	it("does nothing on the Lion King PDP until a tool intent is published", () => {
		setPathname("/london/the-lion-king-tickets");
		render(<WebMcpLivePageBridge />);
		expect(navigate).not.toHaveBeenCalled();
		publishLivePageIntent({ kind: "search", query: "The Lion King", city: "london" });
		publishLivePageIntent({ kind: "tonight", city: "london" });
		expect(navigate).not.toHaveBeenCalled();
	});

	it("navigates search and tonight when those pages can update", () => {
		setPathname("/search");
		render(<WebMcpLivePageBridge />);

		publishLivePageIntent({ kind: "search", query: "lion king", city: "london" });
		expect(navigate).toHaveBeenCalledWith({
			to: "/search",
			search: { q: "lion king", city: "london" },
		});

		navigate.mockClear();
		publishLivePageIntent({ kind: "tonight", city: "london" });
		expect(navigate).toHaveBeenCalledWith({
			to: "/$city/$slug",
			params: { city: "london", slug: "today" },
		});
	});

	it("does not navigate checkout when an agent searches", () => {
		setPathname("/book/checkout");
		render(<WebMcpLivePageBridge />);
		publishLivePageIntent({ kind: "search", query: "lion king", city: "london" });
		expect(navigate).not.toHaveBeenCalled();
	});

	it("selects a booking date without opening checkout", () => {
		setPathname("/book/london/the-lion-king-tickets/2026-09-01");
		render(<WebMcpLivePageBridge />);
		publishLivePageIntent({
			kind: "availability",
			dateFrom: "2026-09-05",
			dates: ["2026-09-05"],
		});
		expect(navigate).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "/book/$city/$slug/$date",
				params: { city: "london", slug: "the-lion-king-tickets", date: "2026-09-05" },
			}),
		);
		expect(navigate.mock.calls[0]?.[0]).not.toEqual(expect.objectContaining({ to: "/book/checkout" }));
	});
});
