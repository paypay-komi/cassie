const { Events } = require("discord.js");
const prisma = require("../prisma/client");
const { getLogger } = require("../lib/logger");
const {
	recordVoiceActivity,
	startVoiceSessionRecord,
	endVoiceSessionRecord,
} = require("../lib/activity.js");

const log = getLogger("member activity voice");
const voiceSessions = new Map();
const { handleRoleAssignment } = require("../lib/roleRequirementEvaluator.js");

async function startVoiceSession(guildId, userId, channelId) {
	voiceSessions.set(`${guildId}:${userId}`, {
		startedAt: Date.now(),
		channelId,
	});
	await prisma.guildMemberActivity
		.upsert({
			where: { guildId_userId: { guildId, userId } },
			create: {
				guildId,
				userId,
				voiceJoinedAt: new Date(),
				voiceChannelId: channelId,
				lastVoiceAt: new Date(),
			},
			update: {
				voiceJoinedAt: new Date(),
				voiceChannelId: channelId,
				lastVoiceAt: new Date(),
			},
		})
		.catch(() => {});
	await startVoiceSessionRecord(
		prisma,
		guildId,
		userId,
		channelId,
		new Date(),
	).catch((err) =>
		log.warn(`Failed to open voice session: ${err.message}`),
	);
}

async function endVoiceSession(guildId, userId) {
	const key = `${guildId}:${userId}`;
	const memory = voiceSessions.get(key);
	voiceSessions.delete(key);

	const closed = await endVoiceSessionRecord(
		prisma,
		guildId,
		userId,
		new Date(),
	).catch((err) => {
		log.warn(`Failed to close voice session: ${err.message}`);
		return null;
	});

	let startedAt = closed
		? new Date(closed.startedAt)
		: memory
			? new Date(memory.startedAt)
			: null;
	let channelId = closed?.channelId || memory?.channelId || null;
	if (!startedAt || !channelId) {
		const row = await prisma.guildMemberActivity
			.findUnique({
				where: { guildId_userId: { guildId, userId } },
				select: { voiceJoinedAt: true, voiceChannelId: true },
			})
			.catch(() => null);
		startedAt = startedAt || row?.voiceJoinedAt || null;
		channelId = channelId || row?.voiceChannelId || null;
	}
	if (!startedAt) return;

	const seconds =
		closed?.seconds ??
		Math.floor((Date.now() - startedAt.getTime()) / 1000);
	if (seconds <= 0) {
		await prisma.guildMemberActivity
			.update({
				where: { guildId_userId: { guildId, userId } },
				data: { voiceJoinedAt: null, voiceChannelId: null },
			})
			.catch(() => {});
		return;
	}

	await prisma.guildMemberActivity
		.upsert({
			where: { guildId_userId: { guildId, userId } },
			create: {
				guildId,
				userId,
				voiceSeconds: seconds,
				voiceJoinedAt: null,
				voiceChannelId: null,
			},
			update: {
				voiceSeconds: { increment: seconds },
				voiceJoinedAt: null,
				voiceChannelId: null,
			},
		})
		.catch((err) =>
			log.warn(`Failed to record voice time: ${err.message}`),
		);

	await recordVoiceActivity(
		prisma,
		guildId,
		userId,
		channelId,
		startedAt,
		seconds,
	).catch((err) =>
		log.warn(`Failed to record hourly voice: ${err.message}`),
	);
}

module.exports = {
	name: Events.VoiceStateUpdate,
	description: "updates member voice activity",

	/**
	 * @param {Client} client
	 * @param {VoiceState} oldState
	 * @param {VoiceState} newState
	 */
	async execute(client, oldState, newState) {
		if (newState.member?.user.bot || oldState.member?.user.bot) return;

		const guildId = newState.guild?.id || oldState.guild?.id;
		const userId = newState.id || oldState.id;
		if (!guildId || !userId) return;

		// Joined voice
		if (!oldState.channelId && newState.channelId) {
			await startVoiceSession(guildId, userId, newState.channelId);
			await handleRoleAssignment(newState.guild, userId);
			return;
		}

		// Moved between channels: close the old session, open a new one
		if (oldState.channelId && newState.channelId) {
			if (oldState.channelId !== newState.channelId) {
				await endVoiceSession(guildId, userId);
				await startVoiceSession(guildId, userId, newState.channelId);
			}
			return;
		}

		// Left voice
		if (oldState.channelId && !newState.channelId) {
			await endVoiceSession(guildId, userId);
		}
		if (oldState.guild && oldState.id) {
			await handleRoleAssignment(oldState.guild, oldState.id);
		}
	},
};
