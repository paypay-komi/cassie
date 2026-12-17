/**
 * Burrow tally.
 * Hugs, pats, slaps, and smacks count when someone else receives them.
 * Kisses count as given by the bunny who sent them.
 * The classic hug / pat / slap / kiss commands write here too.
 */

const DISPLAY = [
	["hug", "received", "Hugs received"],
	["pat", "received", "Pats received"],
	["slap", "received", "Slaps received"],
	["smack", "received", "Smacks received"],
	["kiss", "given", "Kisses given"],
];

const RECEIVED = new Set(["hug", "pat", "slap", "smack"]);

function planBumps(action, actorId, targetId) {
	if (!actorId) return [];
	if (action === "kiss") return [{ userId: actorId, action, field: "given" }];
	if (RECEIVED.has(action) && targetId && targetId !== actorId) {
		return [{ userId: targetId, action, field: "received" }];
	}
	return [];
}

function renderTally(rows, label) {
	const byAction = new Map((rows || []).map((row) => [row.action, row]));
	const lines = DISPLAY.map(([action, field, title]) => {
		const value = byAction.get(action)?.[field] || 0;
		return `**${title}:** ${value}`;
	});
	return [
		"## Burrow tally",
		label,
		...lines,
		"-# Hugs, pats, slaps, and kisses use those hops. Smacks use `roleplay smack`. 🐰",
	].join("\n");
}

function guildTallyText() {
	return "That tally lives in a server burrow. Hop into a server and try again. 🐰";
}

function tallyAsleepText() {
	return "The burrow tally isn't awake right now. Try again in a minute. 🐰";
}

async function noteAction(prisma, { guildId, actorId, targetId, action }) {
	if (!prisma?.rpanimeActionCount || !guildId) return [];
	const bumps = planBumps(action, actorId, targetId);
	for (const bump of bumps) {
		await prisma.rpanimeActionCount.upsert({
			where: {
				guildId_userId_action: {
					guildId,
					userId: bump.userId,
					action: bump.action,
				},
			},
			create: {
				guildId,
				userId: bump.userId,
				action: bump.action,
				given: bump.field === "given" ? 1 : 0,
				received: bump.field === "received" ? 1 : 0,
			},
			update: { [bump.field]: { increment: 1 } },
		});
	}
	return bumps;
}

async function loadTally(prisma, guildId, userId) {
	if (!prisma?.rpanimeActionCount || !guildId || !userId) return null;
	return prisma.rpanimeActionCount.findMany({ where: { guildId, userId } });
}

module.exports = {
	DISPLAY,
	planBumps,
	renderTally,
	guildTallyText,
	tallyAsleepText,
	noteAction,
	loadTally,
};
