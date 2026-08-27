/**
 * WebMCP origin trial. A missing/blank token is a no-op so
 * browsers without the trial (and deploys that have not registered one)
 * keep progressive enhancement: `registerWebMcp` feature-detects
 * `document.modelContext` / `navigator.modelContext` and does nothing.
 * Token is origin-bound; mint at https://developer.chrome.com/origintrials
 * for https://www.tickadoo.com and https://tickadoo.com, then set
 * `WEBMCP_ORIGIN_TRIAL_TOKEN` in wrangler vars.
 */
export function applyWebMcpOriginTrial(headers: Headers, token: string | undefined): void {
	const value = token?.trim();
	if (!value) return;
	if (!(headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) return;
	headers.append("Origin-Trial", value);
}

export function readWebMcpOriginTrialToken(env: unknown): string | undefined {
	if (!env || typeof env !== "object") return undefined;
	const token = Reflect.get(env, "WEBMCP_ORIGIN_TRIAL_TOKEN");
	return typeof token === "string" ? token : undefined;
}
