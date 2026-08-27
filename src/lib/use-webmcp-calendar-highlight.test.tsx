import { cleanup, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWebMcpCalendarHighlight } from "./use-webmcp-calendar-highlight";
import { publishLivePageIntent } from "./webmcp-live-page";

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

function CalendarProbe({ onDate }: { onDate: (date: string) => void }) {
	const [selectedDate, setSelectedDate] = useState<string | null>(null);
	useWebMcpCalendarHighlight((date) => {
		setSelectedDate(date);
		onDate(date);
	});
	return <div data-tkd-calendar="" data-selected={selectedDate ?? ""} />;
}

function IdleLionKingCalendar() {
	const initialSelection = "2026-09-01";
	const [selectedDate, setSelectedDate] = useState<string | null>(initialSelection);
	useWebMcpCalendarHighlight(setSelectedDate);
	return <div data-selected={selectedDate ?? initialSelection} />;
}

describe("useWebMcpCalendarHighlight", () => {
	it("is inert on first paint so the idle Lion King calendar keeps initialSelection", () => {
		const scroll = vi.fn();
		Element.prototype.scrollIntoView = scroll;
		const onDate = vi.fn();
		render(<CalendarProbe onDate={onDate} />);
		expect(onDate).not.toHaveBeenCalled();
		expect(scroll).not.toHaveBeenCalled();

		const idle = render(<IdleLionKingCalendar />);
		expect(idle.container.firstChild).toHaveAttribute("data-selected", "2026-09-01");
		expect(scroll).not.toHaveBeenCalled();
	});

	it("does not change the date on search, tonight, or a bare hydration event", () => {
		const onDate = vi.fn();
		render(<CalendarProbe onDate={onDate} />);
		window.dispatchEvent(new Event("load"));
		publishLivePageIntent({ kind: "search", query: "lion king", city: "london" });
		publishLivePageIntent({ kind: "tonight", city: "london" });
		expect(onDate).not.toHaveBeenCalled();
	});

	it("selects the availability date without navigating to checkout", () => {
		Element.prototype.scrollIntoView = vi.fn();
		const onDate = vi.fn();
		render(<CalendarProbe onDate={onDate} />);

		publishLivePageIntent({
			kind: "availability",
			dateFrom: "2026-09-05",
			dates: ["2026-09-05"],
		});

		expect(onDate).toHaveBeenCalledWith("2026-09-05");
		expect(onDate).toHaveBeenCalledTimes(1);
	});

	it("ignores search intents so listing updates stay off the calendar", () => {
		const onDate = vi.fn();
		render(<CalendarProbe onDate={onDate} />);
		publishLivePageIntent({ kind: "search", query: "lion king", city: "london" });
		expect(onDate).not.toHaveBeenCalled();
	});
});
