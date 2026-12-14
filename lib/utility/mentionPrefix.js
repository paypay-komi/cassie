"use strict";

function escapeRegExp(value) {
	return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * If the message starts with a bot mention or the bot's name, return the
 * prefix slice (including the trailing space) so the command handler can
 * treat it like c.
 * @returns {string|null}
 */
function matchMentionPrefix(content, { botId, names = [], mentionOn = true, nameOn = true } = {}) {
	const text = String(content || "");
	if (mentionOn && botId && /^\d+$/.test(String(botId))) {
		const mention = text.match(new RegExp(`^<@!?${botId}>\\s*`));
		if (mention && text.slice(mention[0].length).trim()) return mention[0];
	}
	if (!nameOn) return null;
	const unique = [...new Set(names.map((name) => String(name || "").trim()).filter((name) => name.length >= 2))];
	unique.sort((a, b) => b.length - a.length);
	for (const name of unique) {
		const found = text.match(new RegExp(`^${escapeRegExp(name)}[,:]?\\s+`, "i"));
		if (found && text.slice(found[0].length).trim()) return found[0];
	}
	return null;
}

async function matchUtilityMention(message, client) {
	let mentionOn = true;
	let nameOn = true;
	try {
		if (message.guildId && client.db?.prisma?.utilityMentionPrefix) {
			const row = await client.db.prisma.utilityMentionPrefix.findUnique({
				where: { guildId: message.guildId },
			});
			if (row) {
				mentionOn = row.mentionOn;
				nameOn = row.nameOn;
			}
		}
	} catch {
		// Missing table or a tired database: keep both hops on.
	}
	const bot = client.user;
	const me = message.guild?.members?.me;
	const names = [bot?.username, bot?.globalName, me?.nickname, me?.displayName];
	return matchMentionPrefix(message.content, {
		botId: bot?.id,
		names,
		mentionOn,
		nameOn,
	});
}

module.exports = { matchMentionPrefix, matchUtilityMention };
