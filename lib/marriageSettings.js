const DEFAULT_SCOPE = "global";
const DEFAULT_SERVER_LIMIT = 1;
const MAX_SERVER_LIMIT = 100;

const VALID_SCOPES = new Set(["global", "server"]);

function normalizeScope(value) {
	const scope = String(value ?? "").toLowerCase();
	return VALID_SCOPES.has(scope) ? scope : DEFAULT_SCOPE;
}

function parseLimit(value) {
	const text = String(value ?? "").trim();
	if (!/^\d+$/.test(text)) return null;

	const limit = Number(text);
	if (!Number.isInteger(limit) || limit < 1 || limit > MAX_SERVER_LIMIT) {
		return null;
	}
	return limit;
}

function normalizeLimit(value) {
	return parseLimit(value) ?? DEFAULT_SERVER_LIMIT;
}

function normalizeConfig(raw = {}) {
	return {
		scope: normalizeScope(raw?.scope),
		limit: normalizeLimit(raw?.limit),
	};
}

module.exports = {
	DEFAULT_SCOPE,
	DEFAULT_SERVER_LIMIT,
	MAX_SERVER_LIMIT,
	normalizeConfig,
	normalizeLimit,
	normalizeScope,
	parseLimit,
};
