const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
// discord.js names this GuildRoleUpdate. Events.RoleUpdate is undefined, so the loader skipped the file.
module.exports = { name: Events.GuildRoleUpdate, async execute(client, target) { return runtime.onRole(client, "role_update", target); } };
