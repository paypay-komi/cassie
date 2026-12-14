const { Events } = require("discord.js");
const levels = require("../lib/levels");
const { getLogger } = require("../lib/logger");

const log = getLogger("Levels");

// `${guildId}:${userId}` -> session start timestamp
const sessions = new Map();

const VOICE_XP_PER_MIN = 5;

module.exports = {
	name: Events.VoiceStateUpdate,
	async execute(client, oldState, newState) {
		const guild = newState.guild || oldState.guild;
		if (!guild) return;

		const member = newState.member || oldState.member;
		if (!member || member.user.bot) return;

		const key = `${guild.id}:${member.id}`;
		const wasIn = oldState.channelId;
		const nowIn = newState.channelId;

		// Joined voice — start a session
		if (!wasIn && nowIn) {
			sessions.set(key, Date.now());
			return;
		}

		// Left voice — finalize and award
		if (wasIn && !nowIn) {
			const start = sessions.get(key);
			sessions.delete(key);
			if (!start) return;

			const seconds = Math.floor((Date.now() - start) / 1000);

			const prisma = client.db.prisma;

			let config;
			try {
				config = await levels.getConfig(prisma, guild.id);
			} catch {
				return;
			}
			if (!config.enabled) return;
			if (!config.voiceEnabled) return;

			try {
				if (
					await levels.isIgnored(
						prisma,
						guild.id,
						member,
						wasIn,
					)
				)
					return;
			} catch {
				/* ignore */
			}

			let decision = null;
			try {
				decision = await require("../lib/levelmod/runtime").decideVoiceXp(
					client,
					member,
					wasIn,
					seconds,
					config,
					oldState,
				);
			} catch (err) {
				log.warn(`levelmod voice hop skipped: ${err.message}`);
			}

			let gain;
			if (decision?.handled) {
				if (decision.skip) return;
				gain = decision.gain;
			} else {
				if (seconds < 60) return;
				let mult = 1;
				try {
					mult = await levels.multiplierFor(prisma, guild.id, member, wasIn);
				} catch {
					/* ignore */
				}

				gain = Math.max(
					1,
					Math.round(
						(seconds / 60) *
							VOICE_XP_PER_MIN *
							(config.voiceMultiplier ?? 1) *
							mult,
					),
				);
			}

			let res;
			try {
				res = await levels.addVoiceXp(
					prisma,
					guild.id,
					member.id,
					seconds,
					gain,
				);
			} catch (err) {
				log.warn(`addVoiceXp failed: ${err.message}`);
				return;
			}

			let leveledUp = res?.leveledUp;
			let newLevel = res?.after?.level;
			if (decision?.handled) {
				try {
					const fin = await require("../lib/levelmod/runtime").finalize(
						client,
						guild,
						member.id,
						gain,
						decision.settings,
						{},
					);
					if (fin) {
						leveledUp = fin.leveledUp;
						newLevel = fin.level;
					}
				} catch (err) {
					log.warn(`levelmod voice finalize skipped: ${err.message}`);
				}
			}

			if (leveledUp) {
				await levels.handleLevelUp(
					client,
					guild,
					member,
					config,
					newLevel,
				);
			}
			return;
		}

		// Moved between channels — keep the running session as-is
	},
};
