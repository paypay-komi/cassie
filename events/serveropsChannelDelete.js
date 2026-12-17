const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.ChannelDelete, async execute(client, target) { return runtime.onGuildChannel(client, "channel_delete", target); } };
