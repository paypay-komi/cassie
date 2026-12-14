const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.UserUpdate, async execute(client, before, after) { return runtime.onUserUpdate(client, before, after); } };
