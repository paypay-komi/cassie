const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.GuildMemberAdd, async execute(client, member) { return runtime.onMemberAdd(client, member); } };
