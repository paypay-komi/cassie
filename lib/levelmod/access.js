// Who may use levelmod hops: Discord perms, moderator roles, dashboard roles, owner lock.

function memberHasRole(roleIds, allowedIds) {
	const have = new Set(roleIds || []);
	return (allowedIds || []).some((id) => have.has(id));
}

function canModerate({ owner, admin, moderate, ban, manageMessages, manageRoles, roleIds, staffRoleIds }) {
	if (owner || admin || moderate || ban || manageMessages || manageRoles) return true;
	return memberHasRole(roleIds, staffRoleIds);
}

function canEditSettings({ owner, admin, manageGuild, roleIds, dashboardRoleIds }) {
	if (owner || admin || manageGuild) return true;
	return memberHasRole(roleIds, dashboardRoleIds);
}

function xpChangeAllowed({ lockOwnerOnly, owner }) {
	if (!lockOwnerOnly) return true;
	return Boolean(owner);
}

function splitStaff(rows) {
	const moderator = [];
	const dashboard = [];
	for (const row of rows || []) {
		if (row.kind === "dashboard") dashboard.push(row.roleId);
		else if (row.kind === "moderator") moderator.push(row.roleId);
	}
	return { moderator, dashboard };
}

module.exports = {
	memberHasRole,
	canModerate,
	canEditSettings,
	xpChangeAllowed,
	splitStaff,
};
