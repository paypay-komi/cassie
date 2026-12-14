"use strict";

const {
	Events,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
	ActionRowBuilder,
	PermissionsBitField,
} = require("discord.js");
const { buildMessage } = require("../lib/v2Reply");
const { USER_MENUS, MESSAGE_MENUS } = require("../lib/utility/contextMenus");
const { languageFor } = require("../lib/utility/language");
const { t } = require("../lib/utility/i18n");
const { runTranslate } = require("../lib/utility/runText");
const { runMedia } = require("../lib/utility/runRoom");
const { tallyVote } = require("../lib/utility/voiceGate");
const { withUser } = require("../lib/utility/voiceGate");
const parseTime = require("../lib/parseTime");
const { ACCENT, ERROR } = require("../lib/utility/theme");

const MENU_NAMES = new Set([...USER_MENUS, ...MESSAGE_MENUS]);

function trFor(lang) {
	return (key, vars) => t(lang, key, vars);
}

async function langOf(interaction) {
	return languageFor({
		author: interaction.user,
		guildId: interaction.guildId,
		client: interaction.client,
		guild: interaction.guild,
	});
}

async function showUser(interaction, lang) {
	const tr = trFor(lang);
	const user = interaction.targetUser;
	const name = interaction.commandName;
	if (name === "Bunny avatar") {
		const url = user.displayAvatarURL({ size: 512, extension: "png" });
		return interaction.reply({ ...buildMessage(tr("bannerResult", { user: user.username, url }), ACCENT), ephemeral: true });
	}
	const full = await user.fetch().catch(() => user);
	if (name === "Bunny banner") {
		const url = full.bannerURL?.({ size: 512, extension: "png" });
		const text = url ? tr("bannerResult", { user: user.username, url }) : tr("bannerNone", { user: user.username });
		return interaction.reply({ ...buildMessage(text, url ? ACCENT : ERROR), ephemeral: true });
	}
	const banner = full.bannerURL?.({ size: 256, extension: "png" }) || "no banner";
	const text = [
		`## 🐰 ${user.username}`,
		`**Id:** \`${user.id}\``,
		`**Created:** ${user.createdAt?.toISOString?.() || "?"}`,
		user.displayAvatarURL({ size: 256, extension: "png" }),
		banner,
	].join("\n");
	return interaction.reply({ ...buildMessage(text, ACCENT), ephemeral: true });
}

async function showMessage(interaction, lang) {
	const tr = trFor(lang);
	const message = interaction.targetMessage;
	const name = interaction.commandName;
	if (name === "Hop translate") {
		const fake = { author: interaction.user, guildId: interaction.guildId, client: interaction.client, guild: interaction.guild };
		const result = await runTranslate(fake, message.content.split(/\s+/), { t: tr, lang });
		return interaction.reply({ ...buildMessage(result.text, result.error ? ERROR : ACCENT), ephemeral: true });
	}
	if (name === "Hop media") {
		const link = message.content.match(/https?:\/\/\S+/)?.[0];
		const result = await runMedia(fakeMessage(interaction), link ? [link] : [], { t: tr });
		return interaction.reply({ ...buildMessage(result.text, result.error ? ERROR : ACCENT), ephemeral: true });
	}
	if (name === "Burrow remind") {
		const modal = new ModalBuilder().setCustomId(`utility:remind:${message.id}`).setTitle("Burrow reminder");
		const when = new TextInputBuilder().setCustomId("when").setLabel("When").setStyle(TextInputStyle.Short).setRequired(true).setPlaceholder("10m");
		modal.addComponents(new ActionRowBuilder().addComponents(when));
		return interaction.showModal(modal);
	}
	if (message.author?.id !== interaction.client.user?.id) {
		return interaction.reply({
			...buildMessage("Discord won't let a bunny rewrite someone else's words. Here's the text so you can copy it:\n" + message.content.slice(0, 1500), ERROR),
			ephemeral: true,
		});
	}
	if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageMessages)) {
		return interaction.reply({ ...buildMessage(tr("waitStaff"), ERROR), ephemeral: true });
	}
	const modal = new ModalBuilder().setCustomId(`utility:edit:${message.channelId}:${message.id}`).setTitle("Paw edit");
	const input = new TextInputBuilder().setCustomId("body").setLabel("New words").setStyle(TextInputStyle.Paragraph).setRequired(true).setValue(message.content.slice(0, 1000));
	modal.addComponents(new ActionRowBuilder().addComponents(input));
	return interaction.showModal(modal);
}

function fakeMessage(interaction) {
	return { author: interaction.user, guildId: interaction.guildId, client: interaction.client, guild: interaction.guild, content: "" };
}

module.exports = {
	name: Events.InteractionCreate,
	async execute(client, interaction) {
		try {
			if (interaction.isUserContextMenuCommand?.() && MENU_NAMES.has(interaction.commandName)) {
				const lang = await langOf(interaction);
				return showUser(interaction, lang);
			}
			if (interaction.isMessageContextMenuCommand?.() && MENU_NAMES.has(interaction.commandName)) {
				const lang = await langOf(interaction);
				return showMessage(interaction, lang);
			}
			const customId = interaction.customId || "";
			if (!customId.startsWith("utility:")) return;

			const lang = await langOf(interaction);
			const tr = trFor(lang);
			const prisma = client.db?.prisma;

			if (interaction.isButton?.() && customId === "utility:feedback:open") {
				const modal = new ModalBuilder().setCustomId("utility:feedback:modal").setTitle("Carrot mail");
				const input = new TextInputBuilder().setCustomId("note").setLabel("Note").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000);
				modal.addComponents(new ActionRowBuilder().addComponents(input));
				return interaction.showModal(modal);
			}

			if (interaction.isModalSubmit?.() && customId === "utility:feedback:modal") {
				const content = interaction.fields.getTextInputValue("note").trim();
				await prisma.utilityFeedback.create({
					data: { userId: interaction.user.id, guildId: interaction.guildId || null, kind: "feedback", content: content.slice(0, 1000) },
				});
				return interaction.reply({ ...buildMessage(tr("feedbackSaved"), ACCENT), ephemeral: true });
			}

			if (interaction.isModalSubmit?.() && customId.startsWith("utility:remind:")) {
				const messageId = customId.split(":")[2];
				const when = interaction.fields.getTextInputValue("when");
				const ms = parseTime(when);
				if (!ms) return interaction.reply({ ...buildMessage(tr("badInput", { detail: when }), ERROR), ephemeral: true });
				const channel = interaction.channel;
				const source = await channel?.messages?.fetch(messageId).catch(() => null);
				const content = (source?.content || "reminder").slice(0, 500);
				await prisma.reminder.create({
					data: {
						userId: interaction.user.id,
						content,
						remindAt: new Date(Date.now() + ms),
						remindInChannel: false,
					},
				});
				return interaction.reply({ ...buildMessage(tr("saved"), ACCENT), ephemeral: true });
			}

			if (interaction.isModalSubmit?.() && customId.startsWith("utility:edit:")) {
				const [, , channelId, messageId] = customId.split(":");
				if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageMessages)) {
					return interaction.reply({ ...buildMessage(tr("waitStaff"), ERROR), ephemeral: true });
				}
				const channel = await client.channels.fetch(channelId).catch(() => null);
				const message = await channel?.messages?.fetch(messageId).catch(() => null);
				if (!message || message.author?.id !== client.user?.id) {
					return interaction.reply({ ...buildMessage(tr("failed", { detail: "not mine" }), ERROR), ephemeral: true });
				}
				const body = interaction.fields.getTextInputValue("body").slice(0, 2000);
				await message.edit({ content: body, components: [], embeds: [] }).catch(async () => {
					await message.edit(body);
				});
				return interaction.reply({ ...buildMessage(tr("saved"), ACCENT), ephemeral: true });
			}

			if (interaction.isButton?.() && customId.startsWith("utility:wait:")) {
				const [, , vote, requestId] = customId.split(":");
				if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.ManageChannels)) {
					return interaction.reply({ ...buildMessage(tr("waitStaff"), ERROR), ephemeral: true });
				}
				const request = await prisma.utilityWaitingRequest.findUnique({ where: { id: requestId } });
				if (!request || request.status !== "pending") {
					return interaction.reply({ ...buildMessage(tr("vkClosed"), ERROR), ephemeral: true });
				}
				if (vote === "yes") {
					const gate = await prisma.utilityVoiceGate.findUnique({
						where: { guildId_channelId: { guildId: request.guildId, channelId: request.channelId } },
					});
					const allowUserIds = withUser(gate?.allowUserIds || [], request.userId, true);
					if (gate) {
						await prisma.utilityVoiceGate.update({
							where: { guildId_channelId: { guildId: request.guildId, channelId: request.channelId } },
							data: { allowUserIds },
						});
					}
					const channel = await client.channels.fetch(request.channelId).catch(() => null);
					await channel?.permissionOverwrites?.edit(request.userId, { Connect: true }).catch(() => {});
					const member = await interaction.guild?.members.fetch(request.userId).catch(() => null);
					if (member?.voice?.channel) await member.voice.setChannel(request.channelId).catch(() => {});
					await prisma.utilityWaitingRequest.update({ where: { id: requestId }, data: { status: "approved" } });
					return interaction.update(buildMessage(tr("waitYes"), ACCENT));
				}
				await prisma.utilityWaitingRequest.update({ where: { id: requestId }, data: { status: "denied" } });
				return interaction.update(buildMessage(tr("waitNo"), ERROR));
			}

			if (interaction.isButton?.() && customId.startsWith("utility:votekick:")) {
				const [, , vote, voteId] = customId.split(":");
				const row = await prisma.utilityVoteKick.findUnique({ where: { id: voteId } });
				if (!row || row.status !== "open") {
					return interaction.reply({ ...buildMessage(tr("vkClosed"), ERROR), ephemeral: true });
				}
				const channel = await client.channels.fetch(row.channelId).catch(() => null);
				const member = channel?.members?.get(interaction.user.id);
				if (!member) return interaction.reply({ ...buildMessage(tr("vkNotHere"), ERROR), ephemeral: true });
				if (interaction.user.id === row.targetId) {
					return interaction.reply({ ...buildMessage(tr("vkSame"), ERROR), ephemeral: true });
				}
				const yes = vote === "yes" ? withUser(row.yesUserIds, interaction.user.id, true) : withUser(row.yesUserIds, interaction.user.id, false);
				const no = vote === "no" ? withUser(row.noUserIds, interaction.user.id, true) : withUser(row.noUserIds, interaction.user.id, false);
				const eligible = [...channel.members.values()].filter((person) => !person.user.bot && person.id !== row.targetId).length;
				const state = tallyVote({ yes, no, eligible, needed: row.needed });
				await prisma.utilityVoteKick.update({
					where: { id: voteId },
					data: { yesUserIds: yes, noUserIds: no, status: state === "open" ? "open" : state },
				});
				if (state === "passed") {
					await channel.members.get(row.targetId)?.voice?.disconnect("vote kick").catch(() => {});
					return interaction.update(buildMessage(tr("vkPass", { id: row.targetId }), ACCENT));
				}
				if (state === "failed") return interaction.update(buildMessage(tr("vkFail"), ERROR));
				return interaction.reply({ ...buildMessage(tr("vkOpen", { id: row.targetId, yes: yes.length, needed: row.needed }), ACCENT), ephemeral: true });
			}
		} catch (error) {
			if (interaction.isRepliable?.() && !interaction.replied && !interaction.deferred) {
				await interaction.reply({ ...buildMessage(`The hop stumbled. ${error.message}`, ERROR), ephemeral: true }).catch(() => {});
			}
		}
	},
};
