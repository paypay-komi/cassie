const { Events } = require("discord.js");
const runtime = require("../lib/serverops/runtime");
// discord.js names this GuildRoleDelete. Events.RoleDelete is undefined, so the loader skipped the file.
module.exports = { name: Events.GuildRoleDelete, async execute(client, target) { return runtime.onRole(client, "role_delete", target); } };
