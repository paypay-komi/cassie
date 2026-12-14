const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.VoiceStateUpdate, async execute(client, before, after) { return runtime.onVoice(client, before, after); } };
