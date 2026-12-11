const { Events } = require("discord.js");
const { syncMemberRoleLinks } = require("../lib/roleLinks");

function rolesChanged(oldMember, newMember) {
	const oldRoles = oldMember?.roles?.cache;
	const newRoles = newMember?.roles?.cache;
	if (!oldRoles || !newRoles) return true;
	if (oldRoles.size !== newRoles.size) return true;
	for (const id of newRoles.keys()) {
		if (!oldRoles.has(id)) return true;
	}
	return false;
}

module.exports = {
	name: Events.GuildMemberUpdate,

	async execute(client, oldMember, newMember) {
		if (!rolesChanged(oldMember, newMember)) return;
		await syncMemberRoleLinks(newMember.guild, newMember).catch(() => {});
	},
};