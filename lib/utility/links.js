"use strict";

const { BOT_PERMISSIONS_INT } = require("../botPermissions");

function siteOrigin() {
	return String(process.env.BASE_URL || "https://cassiethebot.com").replace(/\/$/, "");
}

function botInviteUrl(clientId) {
	const id = clientId || "";
	if (!/^\d{15,22}$/.test(id)) return `${siteOrigin()}/invite`;
	return `https://discord.com/oauth2/authorize?client_id=${id}&permissions=${BOT_PERMISSIONS_INT}&scope=${encodeURIComponent("bot applications.commands")}`;
}

function pageLinks() {
	const site = siteOrigin();
	return {
		site,
		invite: `${site}/invite`,
		support: `${site}/support`,
		terms: `${site}/terms`,
		privacy: `${site}/privacy`,
		changelog: "https://github.com/paypay-komi/cassie/commits/master",
		docs: `${site}/`,
	};
}

module.exports = { siteOrigin, botInviteUrl, pageLinks };
