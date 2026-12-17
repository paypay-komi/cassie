const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.GuildMemberUpdate, async execute(client, before, after) { return runtime.onMemberUpdate(client, before, after); } };
