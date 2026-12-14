// Build (and, when asked, send) a bunny level-up. Returns false when the
// guild has not turned on embeds, images, or the extra tags, so Cassie's
// existing announcement keeps running.

const { EmbedBuilder } = require("discord.js");
const { renderTags, wantsCustomAnnounce } = require("./tags");
const { levelFromTotal, curveOf, xpToNext } = require("./curve");
const { levelCardPng } = require("./image");

function tagVars({ member, level, settings, templateRole, earned }) {
	const curve = curveOf(settings || { curve: "legacy" });
	const state = levelFromTotal(curve, 0);
	void state;
	const previous = Math.max(0, level - 1);
	const capped = curve.maxLevel > 0 && level >= curve.maxLevel;
	const needed = capped ? 0 : xpToNext(curve, level);
	return {
		user: `<@${member.id}>`,
		level: String(level),
		previous: String(previous),
		next: capped ? "max" : String(level + 1),
		needed: String(needed),
		role: templateRole || "",
		earned: Boolean(earned),
	};
}

function buildLevelUpPayload({ settings, template, vars, image }) {
	const text = renderTags(template, vars);
	const files = image ? [{ attachment: image, name: "hop-level.png" }] : [];
	if (settings?.levelUpEmbed) {
		const embed = new EmbedBuilder()
			.setColor(settings.levelUpEmbedColor || 0xf4a7c3)
			.setTitle("🐰 A new hop!")
			.setDescription(text.slice(0, 4096));
		return { embeds: [embed], files, allowedMentions: { users: [vars.user.replace(/\D/g, "")] } };
	}
	return {
		content: text.slice(0, 2000),
		files,
		allowedMentions: { users: [vars.user.replace(/\D/g, "")] },
	};
}

async function sendLevelUp(client, guild, member, config, newLevel) {
	const prisma = client?.db?.prisma;
	if (!prisma?.levelmodGuild) return false;
	const settings = await prisma.levelmodGuild.findUnique({ where: { guildId: guild.id } }).catch(() => null);
	const template = config?.levelUpMessage || "{user} reached **level {level}**! 🐰";
	if (!wantsCustomAnnounce(settings, template)) return false;

	let roleName = "";
	let earned = false;
	try {
		const rewards = await prisma.levelRoleReward.findMany({ where: { guildId: guild.id, level: newLevel } });
		if (rewards?.length) {
			earned = true;
			const role = guild.roles?.cache?.get(rewards[0].roleId);
			roleName = role?.name || "a role";
		}
	} catch {
		/* rewards are optional */
	}

	const vars = tagVars({
		member,
		level: newLevel,
		settings,
		templateRole: roleName,
		earned,
	});
	// Fill needed from the member's real progress when we can.
	try {
		const row = await prisma.memberXP.findUnique({
			where: { guildId_userId: { guildId: guild.id, userId: member.id } },
		});
		if (row) {
			const progress = levelFromTotal(settings, Number(row.xp));
			vars.needed = String(progress.needed);
			vars.level = String(progress.level);
			vars.previous = String(Math.max(0, progress.level - 1));
			vars.next = progress.needed === 0 && settings.maxLevel > 0 ? "max" : String(progress.level + 1);
		}
	} catch {
		/* keep the simple tags */
	}

	let image = null;
	if (settings.levelUpImage) {
		try {
			const name = member.displayName || member.user?.username || "bunny";
			image = await levelCardPng({
				name,
				level: Number(vars.level) || newLevel,
				current: 0,
				needed: Number(vars.needed) || 1,
			});
		} catch {
			image = null;
		}
	}

	const payload = buildLevelUpPayload({ settings, template, vars, image });
	let sent = false;
	if (config?.channelId) {
		const ch = guild.channels?.cache?.get(config.channelId);
		if (ch?.isTextBased?.()) {
			await ch.send(payload).then(() => { sent = true; }).catch(() => {});
		}
	}
	if (config?.dmLevelUp && member.send) {
		await member.send({ content: `🥕 You hopped to **level ${vars.level}** in **${guild.name}**.` }).catch(() => {});
		sent = true;
	}
	return sent;
}

module.exports = {
	tagVars,
	buildLevelUpPayload,
	sendLevelUp,
};
