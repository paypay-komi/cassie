// AI-assisted: if a "uwu locked" user posts, delete the message and repost it
// through a webhook as them, in uwu speak.
const { Events, AttachmentBuilder } = require("discord.js");
const axios = require("axios");
const uwuLock = require("../lib/uwuLock");
const { uwuify } = require("../lib/uwu");
const { getWebhook, recreateWebhook } = require("../lib/uwuWebhook");
const { getLogger } = require("../lib/logger");

const log = getLogger("UwuLock");
const MAX_CONTENT = 2000;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const RECREATE_CODES = new Set([10015, 50027]);

async function memberRoleIds(message) {
	if (message.member?.roles?.cache) {
		return [...message.member.roles.cache.keys()];
	}
	const member = await message.guild.members
		.fetch(message.author.id)
		.catch(() => null);
	return member?.roles?.cache ? [...member.roles.cache.keys()] : [];
}

async function isMessageLocked(client, message) {
	const state = await uwuLock.getSets(client.db.prisma, message.guildId);
	if (state.users.has(message.author.id)) return true;
	if (!state.roles.size) return false;
	if (state.roles.has(message.guildId)) return true;
	const roleIds = await memberRoleIds(message);
	return roleIds.some((id) => state.roles.has(id));
}

module.exports = {
	name: Events.MessageCreate,
	description: "Reposts uwu-locked users' messages in uwu speak",

	async execute(client, message) {
		if (!message.guildId || !message.guild) return;
		if (message.author?.bot || message.webhookId || message.system) return;

		let locked;
		try {
			locked = await isMessageLocked(client, message);
		} catch (err) {
			log.warn(`lock lookup failed for ${message.guildId}: ${err?.message || err}`);
			return;
		}
		if (!locked) return;

		const content = uwuify(message.content || "").slice(0, MAX_CONTENT);
		const files = [];
		for (const att of message.attachments.values()) {
			if (att.size && att.size > MAX_FILE_BYTES) continue;
			try {
				const res = await axios.get(att.url, {
					responseType: "arraybuffer",
					timeout: 15000,
					maxContentLength: MAX_FILE_BYTES,
				});
				files.push(
					new AttachmentBuilder(Buffer.from(res.data), {
						name: att.name || "file",
					}),
				);
			} catch {
				// skip attachments we cannot fetch
			}
		}
		if (!content && !files.length) return;

		const author = message.member || message.author;
		const send = (webhook) =>
			webhook.send({
				content: content || undefined,
				username: author.displayName || message.author.username,
				avatarURL: author.displayAvatarURL(),
				files,
				allowedMentions: { parse: [] },
			});

		let webhook;
		let sent;
		try {
			webhook = await getWebhook(client.db.prisma, message.channel);
			try {
				sent = await send(webhook);
			} catch (err) {
				if (!RECREATE_CODES.has(err?.code)) throw err;
				webhook = await recreateWebhook(client.db.prisma, message.channel);
				sent = await send(webhook);
			}
		} catch (err) {
			// Keep the original message when the repost cannot be created.
			log.warn(`repost failed in ${message.channelId}: ${err?.message || err}`);
			return;
		}

		try {
			await message.delete();
		} catch (err) {
			if (err?.code === 10008) return;
			log.warn(`could not delete locked message ${message.id}: ${err?.message || err}`);
			// Don't leave a duplicate behind if the original survived.
			if (sent?.id) await webhook.deleteMessage(sent.id).catch(() => {});
		}
	},
};
