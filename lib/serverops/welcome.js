// Rich burrow greetings. Plain invite welcomes stay on the existing welcome config.
const { escapeXml } = require("../publicText");
const { DEFAULT_ACCENT, accentHex } = require("../rankCard");

function applyTokens(text, vars = {}) {
	return String(text || "")
		.replaceAll("{user}", vars.user || "")
		.replaceAll("{username}", vars.username || "")
		.replaceAll("{guild}", vars.guild || "")
		.replaceAll("{count}", String(vars.count ?? ""));
}

function pingAllowed(lastAt, now = Date.now(), cooldownSec = 60) {
	const wait = Math.max(0, Number(cooldownSec) || 0) * 1000;
	if (!wait) return true;
	if (!lastAt) return true;
	return now - new Date(lastAt).getTime() >= wait;
}

function welcomePayload(config = {}, vars = {}, { now = Date.now() } = {}) {
	if (config.enabled === false) return { skip: true, reason: "off" };
	if (!config.channelId) return { skip: true, reason: "channel" };
	if (vars.bot && config.ignoreBots !== false) return { skip: true, reason: "bot" };
	const embedIn = config.embed || {};
	const description = applyTokens(embedIn.description || config.text || "Welcome to the burrow, {user}!", vars);
	const embed = {
		author: applyTokens(embedIn.author || "", vars) || null,
		title: applyTokens(embedIn.title || "A new bunny hopped in", vars),
		description,
		fields: Array.isArray(embedIn.fields)
			? embedIn.fields.slice(0, 5).map((field) => ({
				name: applyTokens(field.name || "Note", vars).slice(0, 80),
				value: applyTokens(field.value || "—", vars).slice(0, 200),
			}))
			: [],
		image: embedIn.image || null,
		footer: applyTokens(embedIn.footer || "Cassie · burrow greetings", vars) || null,
		color: Number.isInteger(embedIn.color) ? embedIn.color : DEFAULT_ACCENT,
	};
	const buttons = (config.buttons || [])
		.filter((button) => button?.label && /^https?:\/\//i.test(button.url || ""))
		.slice(0, 5)
		.map((button) => ({ label: String(button.label).slice(0, 80), url: button.url }));
	const reactions = (config.reactions || []).map((emoji) => String(emoji)).filter(Boolean).slice(0, 5);
	const canPing = pingAllowed(config.lastPingAt, now, config.pingCooldownSec ?? 60);
	const pingRoles = canPing ? (config.pingRoleIds || []).slice(0, 3) : [];
	const content = pingRoles.length ? pingRoles.map((id) => `<@&${id}>`).join(" ") : "";
	return {
		skip: false,
		content,
		embed,
		attachmentUrl: config.attachmentUrl || null,
		card: config.card?.enabled ? config.card : null,
		buttons,
		reactions,
		pingRoles,
		pinged: pingRoles.length > 0,
	};
}

function buildWelcomeSvg({ username = "bunny", guild = "the burrow", text = "Welcome", accent = DEFAULT_ACCENT } = {}) {
	const color = accentHex(accent);
	const name = escapeXml(String(username).slice(0, 28));
	const server = escapeXml(String(guild).slice(0, 32));
	const line = escapeXml(String(text).slice(0, 72));
	return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="280" viewBox="0 0 800 280">
  <rect width="800" height="280" rx="28" fill="#1c1418"/>
  <rect x="0" y="0" width="16" height="280" fill="${color}"/>
  <text x="56" y="78" fill="${color}" font-size="22" font-family="Georgia, serif">(\\_/)</text>
  <text x="56" y="108" fill="${color}" font-size="22" font-family="Georgia, serif">(='.'=)</text>
  <text x="180" y="96" fill="#fff6f8" font-size="36" font-family="Georgia, serif">${name}</text>
  <text x="180" y="142" fill="#f2c1d2" font-size="20" font-family="Georgia, serif">${server}</text>
  <text x="56" y="214" fill="#fff6f8" font-size="26" font-family="Georgia, serif">${line}</text>
</svg>`;
}

module.exports = {
	applyTokens,
	pingAllowed,
	welcomePayload,
	buildWelcomeSvg,
};
