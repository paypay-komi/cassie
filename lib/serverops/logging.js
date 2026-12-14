// Audit-style burrow logs. Message delete/edit logging already lives elsewhere.

const LOG_KINDS = [
	"member_join",
	"member_leave",
	"member_roles",
	"nickname",
	"avatar",
	"boost",
	"channel_create",
	"channel_update",
	"channel_delete",
	"role_create",
	"role_update",
	"role_delete",
	"guild_update",
	"emoji",
	"sticker",
	"thread_create",
	"thread_update",
	"thread_delete",
	"voice_join",
	"voice_move",
	"voice_leave",
	"voice_mute",
	"voice_deafen",
	"voice_stream",
	"command_use",
	"mod_action",
];

const AUDIT_NAMES = {
	20: "kick",
	22: "ban",
	23: "unban",
	24: "timeout",
	26: "voice move",
	27: "voice disconnect",
	MemberKick: "kick",
	MemberBanAdd: "ban",
	MemberBanRemove: "unban",
	MemberUpdate: "timeout",
	MemberMove: "voice move",
	MemberDisconnect: "voice disconnect",
};

function loggingConfig(raw) {
	const cfg = raw && typeof raw === "object" ? raw : {};
	return {
		channelId: cfg.channelId || null,
		kinds: cfg.kinds && typeof cfg.kinds === "object" ? cfg.kinds : null,
		ignoreChannels: Array.isArray(cfg.ignoreChannels) ? cfg.ignoreChannels : [],
		ignoreRoles: Array.isArray(cfg.ignoreRoles) ? cfg.ignoreRoles : [],
	};
}

function shouldLog(raw, { kind, channelId, roleIds = [] } = {}) {
	const cfg = loggingConfig(raw);
	if (!cfg.channelId || !LOG_KINDS.includes(kind)) return false;
	if (cfg.kinds && cfg.kinds[kind] === false) return false;
	if (channelId && cfg.ignoreChannels.includes(channelId)) return false;
	if ((roleIds || []).some((id) => cfg.ignoreRoles.includes(id))) return false;
	return true;
}

function formatLog(kind, data = {}) {
	const who = data.userId ? `<@${data.userId}>` : (data.name || "someone");
	const lines = {
		member_join: `🐰 **Hopped in** — ${who} joined the burrow.`,
		member_leave: `🐰 **Hopped out** — ${who} left the burrow.`,
		member_roles: `🐰 **Role change** — ${who}: ${data.detail || "roles updated"}.`,
		nickname: `🐰 **Nickname** — ${who}: ${data.before || "none"} → ${data.after || "none"}.`,
		avatar: `🐰 **New ears** — ${who} changed their avatar.`,
		boost: `🥕 **Boost** — ${who} ${data.detail || "boosted the burrow"}.`,
		channel_create: `🐰 **Channel dug** — ${data.name || "a channel"} was created.`,
		channel_update: `🐰 **Channel tidied** — ${data.name || "a channel"} was updated.`,
		channel_delete: `🐰 **Channel filled in** — ${data.name || "a channel"} was deleted.`,
		role_create: `🐰 **Role sprouted** — ${data.name || "a role"} was created.`,
		role_update: `🐰 **Role brushed** — ${data.name || "a role"} was updated.`,
		role_delete: `🐰 **Role retired** — ${data.name || "a role"} was deleted.`,
		guild_update: `🐰 **Burrow settings** — ${data.detail || "the server was updated"}.`,
		emoji: `🐰 **Emoji** — ${data.detail || "an emoji changed"}.`,
		sticker: `🐰 **Sticker** — ${data.detail || "a sticker changed"}.`,
		thread_create: `🐰 **Thread spun** — ${data.name || "a thread"} was created.`,
		thread_update: `🐰 **Thread** — ${data.name || "a thread"} was updated.`,
		thread_delete: `🐰 **Thread tucked away** — ${data.name || "a thread"} was deleted.`,
		voice_join: `🐰 **Voice** — ${who} joined ${data.channel || "a voice channel"}.`,
		voice_move: `🐰 **Voice** — ${who} moved to ${data.channel || "another channel"}.`,
		voice_leave: `🐰 **Voice** — ${who} left voice.`,
		voice_mute: `🐰 **Mute** — ${who} ${data.detail || "mute changed"}.`,
		voice_deafen: `🐰 **Deafen** — ${who} ${data.detail || "deafen changed"}.`,
		voice_stream: `🐰 **Stream** — ${who} ${data.detail || "stream changed"}.`,
		command_use: `🐰 **Command** — ${who} used \`${data.command || "a command"}\`${data.slash ? " (slash)" : ""}.`,
		mod_action: `🐰 **Mod paw** — ${data.detail || "a mod action"} by ${data.moderatorId ? `<@${data.moderatorId}>` : "someone"}.`,
	};
	return lines[kind] || `🐰 **Burrow log** — ${kind}.`;
}

function memberDiff(before = {}, after = {}) {
	const events = [];
	if ((before.nick || "") !== (after.nick || "")) {
		events.push({
			kind: "nickname",
			data: { userId: after.userId, before: before.nick || "none", after: after.nick || "none" },
		});
	}
	const oldRoles = new Set(before.roles || []);
	const newRoles = new Set(after.roles || []);
	const added = [...newRoles].filter((id) => !oldRoles.has(id));
	const removed = [...oldRoles].filter((id) => !newRoles.has(id));
	if (added.length || removed.length) {
		const bits = [];
		if (added.length) bits.push(`added ${added.map((id) => `<@&${id}>`).join(", ")}`);
		if (removed.length) bits.push(`removed ${removed.map((id) => `<@&${id}>`).join(", ")}`);
		events.push({ kind: "member_roles", data: { userId: after.userId, detail: bits.join("; ") } });
	}
	if (!before.premiumSince && after.premiumSince) {
		events.push({ kind: "boost", data: { userId: after.userId, detail: "started boosting" } });
	} else if (before.premiumSince && !after.premiumSince) {
		events.push({ kind: "boost", data: { userId: after.userId, detail: "stopped boosting" } });
	}
	if (before.avatar !== undefined && before.avatar !== after.avatar) {
		events.push({ kind: "avatar", data: { userId: after.userId } });
	}
	return events;
}

function voiceTransition(before = {}, after = {}) {
	const events = [];
	const userId = after.userId || before.userId;
	if (!before.channelId && after.channelId) {
		events.push({ kind: "voice_join", data: { userId, channel: after.channelName || `<#${after.channelId}>` } });
	} else if (before.channelId && !after.channelId) {
		events.push({ kind: "voice_leave", data: { userId } });
	} else if (before.channelId && after.channelId && before.channelId !== after.channelId) {
		events.push({ kind: "voice_move", data: { userId, channel: after.channelName || `<#${after.channelId}>` } });
	}
	if (Boolean(before.mute) !== Boolean(after.mute) || Boolean(before.serverMute) !== Boolean(after.serverMute)) {
		const on = after.mute || after.serverMute;
		events.push({ kind: "voice_mute", data: { userId, detail: on ? "is muted" : "is unmuted" } });
	}
	if (Boolean(before.deaf) !== Boolean(after.deaf) || Boolean(before.serverDeaf) !== Boolean(after.serverDeaf)) {
		const on = after.deaf || after.serverDeaf;
		events.push({ kind: "voice_deafen", data: { userId, detail: on ? "is deafened" : "is undeafened" } });
	}
	if (Boolean(before.stream) !== Boolean(after.stream)) {
		events.push({ kind: "voice_stream", data: { userId, detail: after.stream ? "started streaming" : "stopped streaming" } });
	}
	return events;
}

function classifyAudit(action, changes = []) {
	const label = AUDIT_NAMES[action] || AUDIT_NAMES[String(action)];
	if (!label) return null;
	if (label === "timeout") {
		const change = (changes || []).find((row) => row.key === "communication_disabled_until");
		if (!change) return null;
		const until = change.new ?? change.after;
		return { kind: "mod_action", detail: until ? "timeout set" : "timeout cleared" };
	}
	return { kind: "mod_action", detail: label };
}

function guildSettingDiff(before = {}, after = {}) {
	const bits = [];
	if (before.name && after.name && before.name !== after.name) bits.push(`name ${before.name} → ${after.name}`);
	if (before.description !== after.description && (before.description || after.description)) {
		bits.push("description updated");
	}
	if (before.verificationLevel !== undefined && before.verificationLevel !== after.verificationLevel) {
		bits.push("verification level updated");
	}
	if (!bits.length) return null;
	return { kind: "guild_update", data: { detail: bits.join("; ") } };
}

module.exports = {
	LOG_KINDS,
	loggingConfig,
	shouldLog,
	formatLog,
	memberDiff,
	voiceTransition,
	classifyAudit,
	guildSettingDiff,
};
