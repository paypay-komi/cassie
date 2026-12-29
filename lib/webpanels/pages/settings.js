// Extra sections shown under the existing Settings tab.
const { PermissionsBitField } = require("discord.js");
const { f, fail } = require("../fields");
const { guildForm, LANGUAGES } = require("../helpers");
const { readLanguage, setLanguage } = require("../../utility/language");
const { fetchImageBuffer } = require("../../remoteImage");

async function dropWebhook(ctx, row) {
	if (!row.webhookId || !row.webhookToken) return;
	const hook = await ctx.client.fetchWebhook(row.webhookId, row.webhookToken).catch(() => null);
	if (hook) await hook.delete("Announcement settings changed from the dashboard").catch(() => {});
}

async function editBot(ctx, data) {
	try {
		const me = await ctx.guild.members.editMe({ ...data, reason: `Dashboard bot profile by ${ctx.userId}` });
		// editMe returns a copy, so update the cached member before reloading.
		if ("nick" in data && ctx.guild.members.me) ctx.guild.members.me.nickname = me?.nickname ?? null;
	} catch (err) {
		fail(`Discord rejected that change: ${err.message}`, 502);
	}
}

async function storeProfile(ctx, data) {
	await ctx.prisma.utilityBotProfile.upsert({
		where: { guildId: ctx.guildId },
		create: { guildId: ctx.guildId, updatedBy: ctx.userId, ...data },
		update: { updatedBy: ctx.userId, ...data },
	});
}

module.exports = {
	id: "settings",
	sections: [
		{
			id: "announcements",
			title: "Cassie announcements",
			description: "Receive Cassie's update announcements in a channel of your choice.",
			commands: ["subscribe", "unsubscribe"],
			perms: ["ManageGuild"],
			botPerms: ["ManageWebhooks"],
			async note(ctx) {
				const row = await ctx.db.announcements.get(ctx.guildId);
				if (row.channelId) return `Subscribed in <#${row.channelId}>.`;
				return row.optedOut ? "This server has opted out of announcements." : "Announcements are not set up yet.";
			},
			fields: [f.channel("channelId", "Announcement channel", { placeholder: "Off", hint: "Cassie creates a webhook in this channel." })],
			async load(ctx) {
				const row = await ctx.db.announcements.get(ctx.guildId);
				return { channelId: row.channelId && ctx.guild.channels.cache.has(row.channelId) ? row.channelId : null };
			},
			async save(ctx, v) {
				const row = await ctx.db.announcements.get(ctx.guildId);
				if (!v.channelId) {
					await dropWebhook(ctx, row);
					await ctx.db.announcements.unsubscribe(ctx.guildId);
					return "Announcements turned off.";
				}
				if (v.channelId === row.channelId && row.webhookId) return "Announcements already go to that channel.";
				const channel = ctx.guild.channels.cache.get(v.channelId);
				if (!channel.permissionsFor(ctx.guild.members.me)?.has(PermissionsBitField.Flags.ManageWebhooks)) {
					fail(`Cassie needs Manage Webhooks in #${channel.name}.`);
				}
				let hook;
				try {
					hook = await channel.createWebhook({ name: ctx.client.user.username, avatar: ctx.client.user.displayAvatarURL(), reason: `Announcement channel set from the dashboard by ${ctx.userId}` });
				} catch (err) {
					fail(`Could not create the webhook: ${err.message}`, 502);
				}
				await ctx.db.announcements.subscribe(ctx.guildId, channel.id, hook.id, hook.token);
				await dropWebhook(ctx, row);
				await hook.send({ content: "✅ **Announcements channel set!** Future updates will appear here via webhook." }).catch(() => {});
				return `Announcements will go to #${channel.name}.`;
			},
		},
		guildForm({
			id: "mentionprefix",
			title: "Mention and name prefixes",
			description: "Let members start commands by mentioning Cassie or typing her name.",
			commands: ["mentionprefix"],
			perms: ["ManageGuild"],
			model: "utilityMentionPrefix",
			defaults: { mentionOn: true, nameOn: true },
			fields: [f.toggle("mentionOn", "Mention prefix", { hint: "@Cassie ping" }), f.toggle("nameOn", "Name prefix", { hint: "Cassie ping" })],
		}),
		{
			id: "language",
			title: "Server language",
			description: "The language Cassie uses for utility commands in this server. Members can still pick their own.",
			commands: ["language"],
			perms: ["ManageGuild"],
			fields: [f.select("language", "Language", { options: LANGUAGES })],
			load: async (ctx) => ({ language: (await readLanguage(ctx.prisma, "guild", ctx.guildId)) || "en" }),
			save: (ctx, v) => setLanguage(ctx.prisma, "guild", ctx.guildId, v.language).then(() => undefined),
		},
		{
			id: "botprofile",
			title: "Cassie's server profile",
			description: "Change how Cassie looks in this server only.",
			commands: ["botprofile"],
			perms: ["ManageGuild"],
			fields: [
				f.text("nick", "Nickname", { maxLength: 32, placeholder: "Default name" }),
				f.textarea("bio", "Bio", { maxLength: 190, placeholder: "Default bio" }),
			],
			async load(ctx) {
				const row = await ctx.prisma.utilityBotProfile.findUnique({ where: { guildId: ctx.guildId } });
				return { nick: ctx.guild.members.me?.nickname || "", bio: row?.bio || "" };
			},
			async save(ctx, v, prev) {
				const data = {};
				if ((v.nick || "") !== prev.nick) data.nick = v.nick;
				if ((v.bio || "") !== prev.bio) data.bio = v.bio;
				if (!Object.keys(data).length) return "Nothing changed.";
				await editBot(ctx, data);
				await storeProfile(ctx, { nick: v.nick, bio: v.bio });
			},
			actions: [
				{
					id: "image",
					label: "Change avatar or banner",
					button: "Update image",
					fields: [
						f.select("kind", "Image", { options: [["avatar", "Avatar"], ["banner", "Banner"]], default: "avatar" }),
						f.url("url", "Image link", { required: true, hint: "Paste a public link to a PNG, JPEG, GIF or WebP image." }),
					],
					async run(ctx, v) {
						let bytes;
						try {
							bytes = await fetchImageBuffer(v.url);
						} catch (err) {
							fail(`Could not load that image: ${err.message}`);
						}
						await editBot(ctx, { [v.kind]: bytes });
						await storeProfile(ctx, {});
						return `Updated Cassie's ${v.kind}.`;
					},
				},
				{
					id: "reset",
					label: "Reset profile",
					description: "Restore Cassie's default nickname, bio, avatar and banner in this server.",
					button: "Reset",
					danger: true,
					confirm: "Reset Cassie's nickname, bio, avatar and banner in this server?",
					async run(ctx) {
						await editBot(ctx, { nick: null, bio: null, avatar: null, banner: null });
						await storeProfile(ctx, { nick: null, bio: null });
						return "Profile reset.";
					},
				},
			],
		},
	],
};
