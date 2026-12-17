const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.GuildMemberRemove, async execute(client, member) { return runtime.onMemberRemove(client, member); } };
