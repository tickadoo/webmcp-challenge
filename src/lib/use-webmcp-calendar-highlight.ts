import { useEffect } from "react";
import {
	preferredAvailabilityDate,
	scrollLivePageCalendar,
	WEBMCP_LIVE_PAGE_EVENT,
	type WebMcpLivePageIntent,
} from "./webmcp-live-page";

/**
 * PDP calendars subscribe so get_availability can select a date in-place.
 * Must not navigate to /book (that is a human click on the cell or CTA).
 */
export function useWebMcpCalendarHighlight(setSelectedDate: (date: string) => void): void {
	useEffect(() => {
		const onIntent = (event: Event) => {
			const intent = (event as CustomEvent<WebMcpLivePageIntent>).detail;
			if (intent?.kind !== "availability") return;
			const date = preferredAvailabilityDate(intent);
			if (!date) return;
			setSelectedDate(date);
			requestAnimationFrame(scrollLivePageCalendar);
		};
		window.addEventListener(WEBMCP_LIVE_PAGE_EVENT, onIntent);
		return () => window.removeEventListener(WEBMCP_LIVE_PAGE_EVENT, onIntent);
	}, [setSelectedDate]);
}
