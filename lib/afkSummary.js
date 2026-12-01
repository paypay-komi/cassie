const crypto = require("crypto");
const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ContainerBuilder,
	SeparatorSpacingSize,
	TextDisplayBuilder,
	time,
	userMention,
	channelMention,
	roleMention,
	cleanContent,
} = require("discord.js");

const SNAPSHOT_TTL_MS = 15 * 60_000;
const snapshots = new Map();

function formatDuration(ms) {
	const sec = Math.floor(ms / 1000);
	if (sec < 60) return `${sec}s`;
	const min = Math.floor(sec / 60);
	const s = sec % 60;
	if (min < 60) return `${min}m ${s}s`;
	const hr = Math.floor(min / 60);
	const m = min % 60;
	if (hr < 24) return `${hr}h ${m}m${s ? ` ${s}s` : ""}`;
	const d = Math.floor(hr / 24);
	const h = hr % 24;
	return `${d}d ${h}h ${m}m`;
}

function truncate(text, max) {
	const value =
		String(text || "No reason")
			.replace(/\s+/g, " ")
			.trim() || "No reason";
	return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function createSnapshot(token, snapshot) {
	snapshots.set(token, snapshot);
	const timer = setTimeout(() => snapshots.delete(token), SNAPSHOT_TTL_MS);
	timer.unref?.();
}

function getAfkSnapshot(token) {
	const snapshot = snapshots.get(token);
	if (!snapshot) return null;
	if (snapshot.expiresAt <= Date.now()) {
		snapshots.delete(token);
		return null;
	}
	return snapshot;
}

function summaryReason(reason) {
	const value = String(reason || "")
		.replace(/\s+/g, " ")
		.trim();
	if (
		!value ||
		/^this user is afk$/i.test(value) ||
		/^no reason\b/i.test(value)
	) {
		return "";
	}
	return value.length > 100 ? `${value.slice(0, 99)}…` : value;
}

function buildSummaryPayload(snapshot, token) {
	const button = new ButtonBuilder()
		.setCustomId(`afk_details:${token}`)
		.setLabel("Details")
		.setStyle(ButtonStyle.Secondary);
	const row = new ActionRowBuilder().addComponents(button);
	const reason = summaryReason(snapshot.afkData?.reason);
	const content = `👋 Welcome back, ${snapshot.userName} — you were away for **${snapshot.goneFor}**${reason ? ` (${reason})` : ""}.`;
	return {
		content,
		components: [row],
		allowedMentions: { users: [snapshot.userId], parse: [] },
	};
}

function buildDetailsContainer(snapshot) {
	const totalMentions = Math.max(
		snapshot.afkData?.mentionCount || 0,
		snapshot.mentions.length,
	);
	const container = new ContainerBuilder()
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				`## Welcome back, ${snapshot.userName}!`,
			),
		)
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				`Your AFK has been removed. You were gone for **${snapshot.goneFor}**.`,
			),
		)
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				`**Reason:** ${truncate(snapshot.afkData?.reason, 1000)}`,
			),
		)
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				`**Since:** ${time(snapshot.since)} (${time(snapshot.since, "R")}) • **Duration:** ${snapshot.goneFor}`,
			),
		);

	if (!snapshot.mentions.length) {
		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				"Nobody mentioned you while you were away.",
			),
		);
		container.setAccentColor(0x5865f2);
		return container;
	}

	const byUser = new Map();
	for (const mention of snapshot.mentions) {
		if (!byUser.has(mention.mentionedBy))
			byUser.set(mention.mentionedBy, []);
		byUser.get(mention.mentionedBy).push(mention);
	}

	const lines = snapshot.mentions.slice(0, 10).map((mention) => {
		const when = time(new Date(mention.createdAt), "R");
		const link =
			mention.guildId !== "DM"
				? `https://discord.com/channels/${mention.guildId}/${mention.channelId}/${mention.messageId}`
				: `https://discord.com/channels/@me/${mention.channelId}/${mention.messageId}`;
		const where =
			mention.guildId !== "DM"
				? `in ${channelMention(mention.channelId)}`
				: "in DMs";
		return `${userMention(mention.mentionedBy)} ${when} ${where} — [Jump](${link})`;
	});
	if (totalMentions > 10) lines.push(`*+ ${totalMentions - 10} more...*`);

	const byUserSummary = [...byUser.entries()]
		.map(([userId, entries]) => `${userMention(userId)} ×${entries.length}`)
		.join(", ")
		.slice(0, 1000);

	container
		.addSeparatorComponents((s) =>
			s.setSpacing(SeparatorSpacingSize.Small).setDivider(true),
		)
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				`### Mentions (${totalMentions} total from ${byUser.size} users)\n${byUserSummary || "—"}`,
			),
		)
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				`### Recent mentions\n${lines.join("\n").slice(0, 3800)}`,
			),
		)
		.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(
				`-# ${totalMentions > 10 ? `Showing 10 most recent of ${totalMentions}` : `Total ${totalMentions} mention(s)`}`,
			),
		);
	container.setAccentColor(0x5865f2);
	return container;
}

function createAfkSummary({ user, afkData, mentions, since }) {
	const goneFor = formatDuration(Math.max(0, Date.now() - since.getTime()));
	const token = crypto.randomBytes(12).toString("base64url");
	const snapshot = {
		userId: user.id,
		userName: user.displayName || user.username,
		afkData,
		mentions,
		since,
		goneFor,
		expiresAt: Date.now() + SNAPSHOT_TTL_MS,
	};
	createSnapshot(token, snapshot);
	return { ...buildSummaryPayload(snapshot, token), token };
}

module.exports = {
	formatDuration,
	createAfkSummary,
	getAfkSnapshot,
	buildDetailsContainer,
};
