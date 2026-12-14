"use strict";

const { normalizeLanguage } = require("./i18n");

async function readLanguage(prisma, scope, scopeId) {
	if (!prisma?.utilityLanguage?.findUnique || !scopeId) return null;
	try {
		const row = await prisma.utilityLanguage.findUnique({
			where: { scope_scopeId: { scope, scopeId: String(scopeId) } },
		});
		return row?.language ? normalizeLanguage(row.language) : null;
	} catch {
		return null;
	}
}

async function languageFor(message) {
	const prisma = message.client?.db?.prisma;
	const user = await readLanguage(prisma, "user", message.author?.id);
	if (user) return user;
	const guild = await readLanguage(prisma, "guild", message.guildId);
	if (guild) return guild;
	return "en";
}

async function setLanguage(prisma, scope, scopeId, language) {
	const code = normalizeLanguage(language);
	if (!code) return null;
	return prisma.utilityLanguage.upsert({
		where: { scope_scopeId: { scope, scopeId: String(scopeId) } },
		create: { scope, scopeId: String(scopeId), language: code },
		update: { language: code },
	});
}

module.exports = { readLanguage, languageFor, setLanguage };
