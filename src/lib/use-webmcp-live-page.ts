import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import {
	type LivePageNavigation,
	resolveLivePageNavigation,
	scrollLivePageCalendar,
	WEBMCP_LIVE_PAGE_EVENT,
	type WebMcpLivePageIntent,
} from "./webmcp-live-page";

function applyLivePageNavigation(navigate: ReturnType<typeof useNavigate>, nav: LivePageNavigation): void {
	if (nav.type === "search") {
		void navigate({ to: "/search", search: { q: nav.q, city: nav.city } });
		return;
	}
	if (nav.type === "cityToday") {
		void navigate({ to: "/$city/$slug", params: { city: nav.city, slug: "today" } });
		return;
	}
	if (nav.type === "productDates") {
		void navigate({
			to: "/$city/$slug",
			params: { city: nav.city, slug: nav.slug },
			search: (prev: Record<string, unknown>) => ({ ...prev, from: nav.from, to: nav.to }),
			replace: true,
			resetScroll: false,
		});
		return;
	}
	if (nav.type === "bookDate") {
		void navigate({
			to: "/book/$city/$slug/$date",
			params: { city: nav.city, slug: nav.slug, date: nav.date },
			search: ({ time: _time, ...rest }: Record<string, unknown>) => rest,
			replace: true,
			resetScroll: false,
		});
	}
}

export function useWebMcpLivePage(): void {
	const navigate = useNavigate();

	useEffect(() => {
		const onIntent = (event: Event) => {
			const intent = (event as CustomEvent<WebMcpLivePageIntent>).detail;
			if (!intent) return;
			const nav = resolveLivePageNavigation(window.location.pathname, intent);
			if (nav.type === "none") return;
			applyLivePageNavigation(navigate, nav);
			if (nav.type === "productDates" || nav.type === "bookDate") {
				requestAnimationFrame(scrollLivePageCalendar);
			}
		};
		window.addEventListener(WEBMCP_LIVE_PAGE_EVENT, onIntent);
		return () => window.removeEventListener(WEBMCP_LIVE_PAGE_EVENT, onIntent);
	}, [navigate]);
}

/** Root-level listener. Renders nothing. */
export function WebMcpLivePageBridge() {
	useWebMcpLivePage();
	return null;
}
