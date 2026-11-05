async function claimEvent(prisma, data) {
	try {
		const log = await prisma.guildBoostEventLog.create({ data });
		return { claimed: true, log };
	} catch (err) {
		if (err?.code === "P2002") return { claimed: false, log: null };
		throw err;
	}
}

async function updateEvent(prisma, id, data) {
	if (!id) return null;
	return prisma.guildBoostEventLog
		.update({ where: { id }, data })
		.catch(() => null);
}

async function logEvent(prisma, data) {
	return claimEvent(prisma, data).catch(() => null);
}

module.exports = { claimEvent, updateEvent, logEvent };
