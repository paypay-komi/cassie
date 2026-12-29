const { EmbedBuilder, PermissionsBitField } = require("discord.js");
const { f, fail } = require("../fields");
const { chan, jump, user } = require("../helpers");
const { messagesGate } = require("../levelmodShared");
const builder = require("../../levelmod/builder");
const roles = require("../../levelmod/roles");
const { sprinkle } = require("../../levelmod/easter");
const { PINK } = require("../../levelmod/theme");

function target(ctx, channelId) {
	const channel = ctx.guild.channels.cache.get(channelId);
	const need = [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages];
	if (ctx.member && !channel.permissionsFor(ctx.member)?.has(need)) fail(`You cannot send messages in #${channel.name}.`, 403);
	if (!channel.permissionsFor(ctx.guild.members.me)?.has(need)) fail(`Cassie cannot send messages in #${channel.name}.`);
	return channel;
}

// Same payload shape that msgbuild save stores.
function specFrom(v) {
	if (!v.title && !v.description && !v.content && !v.buttons.length) fail("Add a title, description or message text.");
	return {
		title: v.title || "",
		description: v.description || "",
		color: roles.parseHex(v.color) ?? PINK,
		content: v.content || "",
		display: v.display,
		buttons: v.buttons,
		fields: v.fields,
	};
}

async function post(channel, payload) {
	try {
		return await channel.send(payload);
	} catch (err) {
		fail(`Cassie could not send that: ${err.message}`, 502);
	}
}

module.exports = {
	id: "messages",
	sections: [
		{
			id: "saved",
			title: "Saved messages",
			description: "Build reusable embeds or panels and send them to any channel.",
			commands: ["levelmod msgbuild"],
			gate: messagesGate,
			restricted: true,
			createLabel: "New message",
			empty: "No saved messages yet.",
			fields: [
				f.text("name", "Name", { required: true, createOnly: true, lower: true, maxLength: 32, placeholder: "welcome", hint: "Letters, numbers and dashes." }),
				f.select("display", "Style", { options: [["embed", "Embed"], ["v2", "Panel"]], default: "embed" }),
				f.text("title", "Title", { maxLength: 256 }),
				f.color("color", "Colour", { default: "#f4a7c3" }),
				f.textarea("description", "Description", { maxLength: 4000, rows: 5 }),
				f.textarea("content", "Message text", { maxLength: 2000, hint: "Shown above an embed." }),
				f.pairs("fields", "Embed fields", { minItems: 0, maxItems: 25, addLabel: "Add field", fields: [f.text("name", "Field name", { required: true, maxLength: 256 }), f.text("value", "Field value", { required: true, maxLength: 1024 })] }),
				f.pairs("buttons", "Link buttons", { minItems: 0, maxItems: 5, addLabel: "Add button", fields: [f.text("label", "Button label", { required: true, maxLength: 80 }), f.url("url", "Link", { required: true })] }),
			],
			async items(ctx) {
				const rows = await ctx.prisma.levelmodSavedMessage.findMany({ where: { guildId: ctx.guildId }, orderBy: { name: "asc" } });
				return rows.map((r) => {
					const s = r.payload || {};
					return {
						id: r.id,
						title: r.name,
						badge: s.display === "v2" ? "Panel" : "Embed",
						meta: `${s.title || (s.description || s.content || "").slice(0, 120)}\nBy ${user(r.authorId)}${r.channelId ? ` · last sent in ${chan(r.channelId)}` : ""}`,
						link: r.messageId ? jump(ctx.guildId, r.channelId, r.messageId) : null,
						values: {
							name: r.name,
							display: s.display || "embed",
							title: s.title || "",
							color: roles.hexText(s.color ?? PINK),
							description: s.description || "",
							content: s.content || "",
							fields: s.fields || [],
							buttons: s.buttons || [],
						},
					};
				});
			},
			async create(ctx, v) {
				const named = builder.savedName(v.name);
				if (named.error) fail(named.error);
				const exists = await ctx.prisma.levelmodSavedMessage.findUnique({ where: { guildId_name: { guildId: ctx.guildId, name: named.name } } });
				if (exists) fail("A saved message already uses that name.", 409);
				await ctx.prisma.levelmodSavedMessage.create({ data: { guildId: ctx.guildId, name: named.name, authorId: ctx.userId, payload: specFrom(v) } });
			},
			update: (ctx, item, v) => ctx.prisma.levelmodSavedMessage.update({ where: { id: item.id }, data: { payload: specFrom(v), authorId: ctx.userId } }),
			remove: (ctx, item) => ctx.prisma.levelmodSavedMessage.delete({ where: { id: item.id } }),
			itemActions: [
				{
					id: "send",
					label: "Send",
					button: "Send message",
					fields: [f.channel("channelId", "Channel", { required: true })],
					async run(ctx, v, item) {
						const channel = target(ctx, v.channelId);
						const row = await ctx.prisma.levelmodSavedMessage.findUnique({ where: { id: item.id } });
						const { sendSpec } = require("../../levelmod/dispatch");
						let sent;
						try {
							sent = await sendSpec(channel, row.payload);
						} catch (err) {
							fail(`Cassie could not send that: ${err.message}`, 502);
						}
						await ctx.prisma.levelmodSavedMessage.update({ where: { id: row.id }, data: { channelId: channel.id, messageId: sent.id } });
						return `Sent to #${channel.name}.`;
					},
				},
			],
		},
		{
			id: "say",
			title: "Speak as Cassie",
			commands: ["levelmod saymsg", "levelmod msgedit"],
			gate: messagesGate,
			restricted: true,
			actions: [
				{
					id: "saymsg",
					label: "Send a message",
					button: "Send",
					fields: [
						f.channel("channelId", "Channel", { required: true }),
						f.textarea("text", "Message", { required: true, maxLength: 2000 }),
						f.toggle("embed", "Send as an embed"),
						f.toggle("vote", "Add 👍 and 👎 reactions"),
					],
					async run(ctx, v) {
						const channel = target(ctx, v.channelId);
						const spoken = sprinkle(v.text);
						const payload = v.embed
							? { embeds: [new EmbedBuilder().setColor(PINK).setDescription(spoken).setFooter({ text: "from cassie" })] }
							: { content: spoken, allowedMentions: { parse: ["users"] } };
						const sent = await post(channel, payload);
						if (v.vote) {
							await sent.react("👍").catch(() => {});
							await sent.react("👎").catch(() => {});
						}
						return `Sent to #${channel.name}.`;
					},
				},
				{
					id: "msgedit",
					label: "Edit one of Cassie's messages",
					button: "Update message",
					fields: [
						f.text("link", "Message link", { required: true, maxLength: 200, placeholder: "https://discord.com/channels/…" }),
						f.textarea("text", "New text", { required: true, maxLength: 4000 }),
					],
					async run(ctx, v) {
						const link = builder.parseMessageLink(v.link);
						if (!link || link.guildId !== ctx.guildId) fail("Paste a message link from this server.");
						const channel = ctx.guild.channels.cache.get(link.channelId);
						if (!channel?.messages) fail("Cassie could not find that channel.", 404);
						if (ctx.member && !channel.permissionsFor(ctx.member)?.has(PermissionsBitField.Flags.ViewChannel)) fail("You cannot see that channel.", 403);
						const msg = await channel.messages.fetch(link.messageId).catch(() => null);
						if (!msg) fail("Cassie could not find that message.", 404);
						const plan = builder.planEdit({ authorId: msg.author?.id, botId: ctx.client.user.id, embedCount: msg.embeds?.length || 0 }, v.text);
						if (plan.error) fail(plan.error);
						try {
							if (plan.embed) await msg.edit({ embeds: [EmbedBuilder.from(msg.embeds[0]).setDescription(plan.description)] });
							else await msg.edit({ content: plan.content, allowedMentions: { parse: ["users"] } });
						} catch (err) {
							fail(`Cassie could not edit that message: ${err.message}`, 502);
						}
						return "Message updated.";
					},
				},
			],
		},
	],
};
