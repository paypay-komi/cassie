"use strict";
/**
 * Spore 3: button panel. /spores posts a message with persistent buttons.
 * Every handler is stateless (works from custom_id alone), so panels keep
 * working after the bot restarts.
 */
const {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	UserSelectMenuBuilder,
	SlashCommandBuilder,
	PermissionFlagsBits: P,
	InteractionContextType,
} = require("discord.js");

const PANEL_PREFIX = "spore:panel:";
const ID = {
	hug: `${PANEL_PREFIX}hug`,
	hugPick: `${PANEL_PREFIX}hugpick`,
	buno: `${PANEL_PREFIX}buno`,
	xfix: `${PANEL_PREFIX}xfix`,
	help: `${PANEL_PREFIX}help`,
};

/** Slash command definition (as JSON, ready to register). */
function panelCommandJSON() {
	return new SlashCommandBuilder()
		.setName("spores")
		.setDescription("post the spore button panel in this channel")
		.setDefaultMemberPermissions(P.ManageGuild) // only mods post panels
		.setContexts(InteractionContextType.Guild)
		.toJSON();
}

function panelRows() {
	return [
		new ActionRowBuilder().addComponents(
			new ButtonBuilder().setCustomId(ID.hug).setLabel("hug someone").setEmoji("🫂").setStyle(ButtonStyle.Primary),
			new ButtonBuilder().setCustomId(ID.buno).setLabel("random emote").setEmoji("🎲").setStyle(ButtonStyle.Secondary),
			new ButtonBuilder().setCustomId(ID.xfix).setLabel("toggle x-fix here").setEmoji("🔧").setStyle(ButtonStyle.Secondary),
			new ButtonBuilder().setCustomId(ID.help).setLabel("help").setEmoji("❔").setStyle(ButtonStyle.Secondary),
		),
	];
}

/** Turn a configured ref (unicode / emote name / emote id) into sendable text. */
function resolveEmoji(interaction, ref) {
	if (!ref) return null;
	if (!/^[A-Za-z0-9_]+$/.test(ref)) return ref; // unicode as typed
	const pool = interaction.guild?.emojis.cache;
	const e = pool?.get(ref) ?? pool?.find((x) => x.name === ref) ??
		interaction.client.emojis.cache.get(ref) ??
		interaction.client.emojis.cache.find((x) => x.name === ref);
	return e ? e.toString() : null;
}

function pickRandomEmoji(interaction, cfg) {
	let pool = cfg.randomEmotes.map((r) => resolveEmoji(interaction, r)).filter(Boolean);
	if (!pool.length) {
		const all = [...(interaction.guild?.emojis.cache?.values() ?? [])];
		pool = all
			.filter((e) => e.available !== false && e.name.startsWith(cfg.randomPrefix))
			.map((e) => e.toString());
	}
	return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}

const HELP = [
	"**spore panel**",
	"🫂 **hug someone**: pick a person, i post the hug",
	"🎲 **random emote**: drops a random emote from this server",
	"🔧 **toggle x-fix here**: (mods) turn the x/twitter link fixer on or off in this channel",
	"",
	"extras that run on their own:",
	"• post a plain x.com link in an x-fix channel and i repost it so it embeds (the ↩️ undo button is yours)",
	"• post a hug/pat emote and i offer an **echo** button, tap it to echo the emote back",
].join("\n");

/** /spores */
async function handlePanelCommand(interaction) {
	return interaction.reply({
		content: "🍄 **spore panel**: one tap, no typing",
		components: panelRows(),
		allowedMentions: { parse: [] },
	});
}

async function handlePanelButton(interaction, ctx) {
	const cfg = ctx.config.panel;

	switch (interaction.customId) {
		case ID.hug:
			return interaction.reply({
				content: "who gets the hug?",
				components: [
					new ActionRowBuilder().addComponents(
						new UserSelectMenuBuilder().setCustomId(ID.hugPick).setPlaceholder("pick a person").setMaxValues(1),
					),
				],
				ephemeral: true,
			});

		case ID.buno: {
			const emoji = pickRandomEmoji(interaction, cfg);
			if (!emoji) {
				return interaction.reply({ content: "no emotes to pick from yet", ephemeral: true });
			}
			return interaction.reply({ content: emoji, allowedMentions: { parse: [] } });
		}

		case ID.xfix: {
			if (!interaction.memberPermissions?.has(P.ManageChannels)) {
				return interaction.reply({ content: "mods only (needs Manage Channels)", ephemeral: true });
			}
			const chId = interaction.channelId;
			if (ctx.config.xfix.channels.includes(chId) || ctx.config.xfix.allowEverywhere) {
				return interaction.reply({
					content: "x-fix is pinned on here by the bot config, change it there",
					ephemeral: true,
				});
			}
			const on = await ctx.store.toggleXfixChannel(interaction.guildId, chId);
			return interaction.reply({
				content: `x-fix is now **${on ? "ON" : "OFF"}** in <#${chId}>`,
				ephemeral: true,
			});
		}

		case ID.help:
			return interaction.reply({ content: HELP, ephemeral: true });
	}
}

/** User select menu from the hug button. */
async function handleHugPick(interaction, ctx) {
	const targetId = interaction.values[0];
	const me = interaction.user.id;
	const hug = resolveEmoji(interaction, ctx.config.panel.hugEmote) ?? "🫂";
	const line =
		targetId === me
			? `<@${me}> gives themselves a hug ${hug}`
			: `<@${me}> hugs <@${targetId}> ${hug}`;

	try {
		await interaction.channel.send({ content: line, allowedMentions: { users: [targetId] } });
	} catch {
		return interaction.update({ content: "i can't post in this channel", components: [] });
	}
	return interaction.update({ content: "hug sent 🫂", components: [] });
}

module.exports = {
	panelCommandJSON, panelRows, handlePanelCommand, handlePanelButton, handleHugPick, PANEL_PREFIX, ID,
};
