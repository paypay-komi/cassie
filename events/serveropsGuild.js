const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.GuildUpdate, async execute(client, before, after) { return runtime.onGuildUpdate(client, before, after); } };
