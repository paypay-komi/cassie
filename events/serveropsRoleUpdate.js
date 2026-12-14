const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
module.exports = { name: Events.RoleUpdate, async execute(client, target) { return runtime.onRole(client, "role_update", target); } };
