// AI-assisted: birthday date parsing + rendering helpers (pure, testable).
const MONTHS = [
	"january", "february", "march", "april", "may", "june",
	"july", "august", "september", "october", "november", "december",
];
const MONTH_ABBR = MONTHS.map((m) => m.slice(0, 3));

const DEFAULT_MESSAGE = "🎉 Happy Birthday, {user}! Everyone in {server} wishes you a great day! 🎂";

function daysInMonth(month) {
	return [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] || 0;
}

function monthFromName(name) {
	const key = String(name || "").toLowerCase().replace(/\./g, "");
	let index = MONTHS.indexOf(key);
	if (index < 0) index = MONTH_ABBR.indexOf(key.slice(0, 3));
	return index >= 0 ? index + 1 : null;
}

// Accepts "MM/DD", "M-D", "Month D", "D Month", "Month D, YYYY", or "M D".
function parseBirthday(input) {
	if (input === null || input === undefined) return null;
	const text = String(input).trim().toLowerCase();
	if (!text) return null;

	let month = null;
	let day = null;
	let match;

	if (
		(match = text.match(
			/^(\d{1,2})\s*[/\-.]\s*(\d{1,2})(?:\s*[/\-.]\s*\d{2,4})?$/,
		))
	) {
		month = Number(match[1]);
		day = Number(match[2]);
	} else if ((match = text.match(/^([a-z]+)\s+(\d{1,2})(?:\s*,?\s*\d{4})?$/))) {
		month = monthFromName(match[1]);
		day = Number(match[2]);
	} else if ((match = text.match(/^(\d{1,2})\s+([a-z]+)$/))) {
		day = Number(match[1]);
		month = monthFromName(match[2]);
	} else if ((match = text.match(/^(\d{1,2})\s+(\d{1,2})$/))) {
		month = Number(match[1]);
		day = Number(match[2]);
	}

	if (!month || !day) return null;
	if (month < 1 || month > 12) return null;
	if (day < 1 || day > daysInMonth(month)) return null;
	return { month, day };
}

function formatBirthday(month, day) {
	const name = MONTHS[month - 1] || "?";
	return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${day}`;
}

function renderMessage(template, vars) {
	const source = String(template || "").trim() || DEFAULT_MESSAGE;
	return source
		.replaceAll("{user}", vars.user ?? "")
		.replaceAll("{server}", vars.server ?? "")
		.replaceAll("{guild}", vars.server ?? "");
}

function pad(n) {
	return String(n).padStart(2, "0");
}

// Convert a UTC timestamp into the user's local calendar parts.
function localParts(nowMs, minsOffset = 0) {
	const d = new Date(nowMs + Number(minsOffset || 0) * 60000);
	const month = d.getUTCMonth() + 1;
	const day = d.getUTCDate();
	return {
		month,
		day,
		hour: d.getUTCHours(),
		dateStr: `${d.getUTCFullYear()}-${pad(month)}-${pad(day)}`,
	};
}

function isBirthdayToday(birthday, nowMs, minsOffset = 0) {
	if (!birthday) return false;
	const local = localParts(nowMs, minsOffset);
	return local.month === birthday.month && local.day === birthday.day;
}

// Announce one member's birthday in a guild (channel + optional DM). Dedupes so
// it only runs once per member per local day.
async function announce(client, guild, cfg, candidate) {
	const prisma = client.db?.prisma;
	if (!prisma) return false;
	const member = await guild.members.fetch(candidate.userId).catch(() => null);
	if (!member) return false;

	// Burrow allow/deny lists. Missing config means the older announcement still runs.
	try {
		const extra = await prisma.serveropsConfig.findUnique({ where: { guildId: guild.id } });
		const rules = extra?.community?.birthday;
		const roleIds = member.roles?.cache ? [...member.roles.cache.keys()] : [];
		const gate = require("./serverops/community");
		if (rules && !gate.birthdayAllowed({ userId: member.id, roleIds, rules })) return false;
	} catch {
		/* serverops tables are optional until migrated */
	}

	try {
		await prisma.birthdayPost.create({
			data: {
				guildId: guild.id,
				userId: candidate.userId,
				date: candidate.dateStr,
			},
		});
	} catch (err) {
		if (err.code === "P2002") return false; // already announced today
		return false;
	}

	const mention = cfg.ping !== false;
	const userText = mention ? `<@${member.id}>` : `**${member.displayName}**`;
	const content = renderMessage(cfg.message, { user: userText, server: guild.name });

	const channel = cfg.channelId
		? await guild.channels.fetch(cfg.channelId).catch(() => null)
		: null;
	if (channel?.isTextBased()) {
		await channel
			.send({
				content,
				allowedMentions: mention ? { users: [member.id] } : { parse: [] },
			})
			.catch(() => {});
	}

	if (cfg.dm) {
		await member
			.send({
				content: renderMessage(cfg.message, {
					user: member.displayName,
					server: guild.name,
				}),
			})
			.catch(() => {});
	}

	return true;
}

module.exports = {
	MONTHS,
	MONTH_ABBR,
	DEFAULT_MESSAGE,
	daysInMonth,
	monthFromName,
	parseBirthday,
	formatBirthday,
	renderMessage,
	localParts,
	isBirthdayToday,
	announce,
};
