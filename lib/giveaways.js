const parseTime = require("./parseTime");
const { clampText, neuterPings } = require("./publicText");

const MIN_MS = 15 * 1000;
const MAX_MS = 30 * 24 * 60 * 60 * 1000;

function pickWinners(ids, count, random = Math.random) {
	const pool = [...new Set(ids.filter(Boolean))];
	for (let i = pool.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[pool[i], pool[j]] = [pool[j], pool[i]];
	}
	const n = Math.max(0, Math.min(Number(count) || 0, pool.length));
	return pool.slice(0, n);
}

function parseGiveawayStart(args) {
	const tokens = [...(args || [])];
	let roleId = null;
	const roleIdx = tokens.indexOf("--role");
	if (roleIdx !== -1) {
		roleId = String(tokens[roleIdx + 1] || "").match(/\d{17,20}/)?.[0] || null;
		if (!roleId) return { error: "role" };
		tokens.splice(roleIdx, 2);
	}
	const duration = parseTime(String(tokens[0] || ""));
	const winners = Number(tokens[1]);
	const prize = neuterPings(clampText(tokens.slice(2).join(" "), 200));
	if (duration == null || duration < MIN_MS || duration > MAX_MS) return { error: "time" };
	if (!Number.isInteger(winners) || winners < 1 || winners > 20) return { error: "winners" };
	if (!prize) return { error: "prize" };
	return { duration, winners, prize, roleId };
}

function renderGiveawayText(row, entryCount) {
	const ends = Math.floor(new Date(row.endsAt).getTime() / 1000);
	const winners = row.winnerIds ? row.winnerIds.split(",").filter(Boolean) : [];
	if (row.cancelled) {
		return `## Giveaway cancelled\n**${row.prize}**\nThis giveaway was cancelled.`;
	}
	if (row.ended) {
		const who = winners.length ? winners.map((id) => `<@${id}>`).join(", ") : "nobody entered";
		return `## Giveaway ended\n**${row.prize}**\nWinner${winners.length === 1 ? "" : "s"}: ${who}`;
	}
	const role = row.requiredRoleId ? `\nRequires <@&${row.requiredRoleId}>` : "";
	return `## Giveaway\n**${row.prize}**\n${row.winnerCount} winner${row.winnerCount === 1 ? "" : "s"} · ends <t:${ends}:R>\nEntries: **${entryCount}**${role}\nPress Join to enter. Press it again to leave.`;
}

module.exports = {
	MIN_MS,
	MAX_MS,
	pickWinners,
	parseGiveawayStart,
	renderGiveawayText,
};
