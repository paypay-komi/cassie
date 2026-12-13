async function isBlocked(prisma, userId, otherId) {
	if (!userId || !otherId || userId === otherId) return false;
	const row = await prisma.actionBlock.findFirst({
		where: {
			OR: [
				{ userId, blockedId: otherId },
				{ userId: otherId, blockedId: userId },
			],
		},
	});
	return Boolean(row);
}

module.exports = { isBlocked };
