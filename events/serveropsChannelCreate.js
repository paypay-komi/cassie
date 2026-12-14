const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.ChannelCreate, async execute(client, target) { return runtime.onGuildChannel(client, "channel_create", target); } };
