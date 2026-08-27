import { describe, expect, it } from "vitest";
import { applyWebMcpOriginTrial, readWebMcpOriginTrialToken } from "./webmcp-origin-trial";

describe("WebMCP Origin-Trial header", () => {
	it("omits the header when the token is missing or blank", () => {
		const headers = new Headers({ "Content-Type": "text/html" });
		applyWebMcpOriginTrial(headers, undefined);
		applyWebMcpOriginTrial(headers, "   ");
		expect(headers.has("origin-trial")).toBe(false);
	});

	it("stamps Origin-Trial on HTML when a token is configured", () => {
		const headers = new Headers({ "Content-Type": "text/html; charset=UTF-8" });
		applyWebMcpOriginTrial(headers, "  trial-token-abc  ");
		expect(headers.get("origin-trial")).toBe("trial-token-abc");
	});

	it("does not attach the trial token to non-HTML responses", () => {
		const headers = new Headers({ "Content-Type": "application/json" });
		applyWebMcpOriginTrial(headers, "trial-token-abc");
		expect(headers.has("origin-trial")).toBe(false);
	});

	it("reads WEBMCP_ORIGIN_TRIAL_TOKEN from the worker env", () => {
		expect(readWebMcpOriginTrialToken({ WEBMCP_ORIGIN_TRIAL_TOKEN: "tok" })).toBe("tok");
		expect(readWebMcpOriginTrialToken({})).toBeUndefined();
		expect(readWebMcpOriginTrialToken(undefined)).toBeUndefined();
	});
});
