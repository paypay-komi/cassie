// Only allow same-origin, absolute-path redirects. Used by the OAuth login
// flow so a crafted ?next= cannot bounce users to another site.
function safeNextPath(value, fallback = "/dashboard") {
	if (typeof value !== "string") return fallback;
	const next = value.trim();
	if (!next || next.length > 500) return fallback;
	if (!next.startsWith("/") || next.startsWith("//")) return fallback;
	if (next.includes("\\") || /[\r\n]/.test(next)) return fallback;
	if (next.startsWith("/login") || next.startsWith("/auth/")) return fallback;
	return next;
}

module.exports = { safeNextPath };
