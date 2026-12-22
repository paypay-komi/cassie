const { Events } = require("discord.js");
const { handleVoiceState } = require("../lib/music/player");

module.exports = {
	name: Events.VoiceStateUpdate,
	description: "Keep music sessions in sync when voice states change",

	async execute(client, oldState, newState) {
		await handleVoiceState(client, oldState, newState);
	},
};
