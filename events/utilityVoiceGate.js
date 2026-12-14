"use strict";

const { Events, PermissionsBitField } = require("discord.js");
const { joinDecision } = require("../lib/utility/voiceGate");
const { buildPanel } = require("../lib/v2Reply");
const { button, row, ButtonStyle } = require("../lib/utility/buttons");
const { t } = require("../lib/utility/i18n");
const { languageFor } = require("../lib/utility/language");

function isStaff(member, guild) {
	return Boolean(
		member.id === guild.ownerId ||
			member.permissions?.has(PermissionsBitField.Flags.ManageChannels),
	);
}

module.exports = {
	name: Events.VoiceStateUpdate,
	async execute(client, oldState, newState) {
		if (!newState.guild || !newState.channelId || oldState.channelId === newState.channelId) return;
		const member = newState.member;
		if (!member || member.user.bot) return;
		const prisma = client.db?.prisma;
		if (!prisma?.utilityVoiceGate) return;

		const gate = await prisma.utilityVoiceGate.findUnique({
			where: { guildId_channelId: { guildId: newState.guild.id, channelId: newState.channelId } },
		}).catch(() => null);

		if (gate) {
			const decision = joinDecision({
				userId: member.id,
				allowUserIds: gate.allowUserIds || [],
				denyUserIds: gate.denyUserIds || [],
				isStaff: isStaff(member, newState.guild),
				passwordSet: Boolean(gate.passwordHash),
			});
			if (decision === "deny") {
				await member.voice.disconnect("utility voice gate").catch(() => {});
				if (gate.passwordHash) {
					await member.send("This voice burrow wants a password. Knock with `c.vcpass knock #channel <password>`.").catch(() => {});
				}
				return;
			}
			if (gate.region && gate.region !== "auto" && newState.channel?.rtcRegion !== gate.region) {
				await newState.channel.setRTCRegion(gate.region).catch(() => {});
			}
		}

		const lobbies = await prisma.utilityVoiceGate.findMany({
			where: { guildId: newState.guild.id, waitingChannelId: newState.channelId },
		}).catch(() => []);
		if (!lobbies?.length) return;

		const dest = lobbies[0];
		const existing = await prisma.utilityWaitingRequest.findFirst({
			where: { guildId: newState.guild.id, channelId: dest.channelId, userId: member.id, status: "pending" },
		}).catch(() => null);
		if (existing) return;

		const request = await prisma.utilityWaitingRequest.create({
			data: { guildId: newState.guild.id, channelId: dest.channelId, userId: member.id },
		}).catch(() => null);
		if (!request) return;

		const lang = await languageFor({ author: member.user, guildId: newState.guild.id, client }).catch(() => "en");
		const tr = (key, vars) => t(lang, key, vars);
		const panel = buildPanel(
			tr("waitAsk", { id: member.id, channel: dest.channelId }),
			[row([
				button(`utility:wait:yes:${request.id}`, tr("buttonYes"), ButtonStyle.Success),
				button(`utility:wait:no:${request.id}`, tr("buttonNo"), ButtonStyle.Secondary),
			])],
		);
		await newState.channel.send(panel).catch(() => {});
	},
};
