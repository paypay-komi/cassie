const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.ChannelUpdate, async execute(client, target) { return runtime.onGuildChannel(client, "channel_update", target); } };
