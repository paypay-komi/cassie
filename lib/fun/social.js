const ZONES = [
	{ name: "seedling burrow", min: 0 },
	{ name: "clover patch", min: 5 },
	{ name: "carrot grove", min: 15 },
	{ name: "moonlit serverstash", min: 30 },
];

function utcDay(ms) {
	return Math.floor(ms / 86400000);
}

function zoneFor(drops) {
	let zone = ZONES[0];
	for (const entry of ZONES) {
		if (drops >= entry.min) zone = entry;
	}
	return zone;
}

function orderedPair(left, right) {
	return left < right ? [left, right] : [right, left];
}

function involves(record, userId) {
	return record.userA === userId || record.userB === userId;
}

function activeBonds(records) {
	return (records || []).filter((row) => row.status === "pending" || row.status === "bonded");
}

function offerRing({ fromId, toId, existing }) {
	if (!fromId || !toId || fromId === toId) {
		return { error: "self", message: "You can't share a carrot ring with yourself." };
	}
	const active = activeBonds(existing);
	if (active.some((row) => row.status === "bonded" && involves(row, fromId))) {
		return { error: "already_bonded", message: "You already wear a life-partner ring. `c.wedring break` sets it down." };
	}
	if (active.some((row) => row.status === "bonded" && involves(row, toId))) {
		return { error: "target_bonded", message: "That bunny already has a life-partner ring." };
	}
	if (active.some((row) => row.status === "pending" && (involves(row, fromId) || involves(row, toId)))) {
		return { error: "pending", message: "A ring is already waiting for an answer in this burrow." };
	}
	const [userA, userB] = orderedPair(fromId, toId);
	return {
		record: {
			userA,
			userB,
			status: "pending",
			proposerId: fromId,
			ring: "carrot ring",
		},
		message: "A carrot ring is held out, warm from a paw.",
	};
}

function respondRing(record, userId, accept, now = Date.now()) {
	if (!record || record.status !== "pending") {
		return { error: "not_pending", message: "That ring offer isn't waiting anymore." };
	}
	if (userId === record.proposerId || (userId !== record.userA && userId !== record.userB)) {
		return { error: "not_target", message: "Only the bunny who was offered the ring can answer." };
	}
	if (!accept) {
		return {
			record: { ...record, status: "declined" },
			message: "The ring was nudged back. No hard feelings, just a hop away.",
		};
	}
	return {
		record: { ...record, status: "bonded", bondedAt: new Date(now) },
		message: "The carrot ring is shared. You are life partners. Love-tree water and group adventures get a bonus.",
	};
}

function breakRing(record, userId) {
	if (!record || record.status !== "bonded") {
		return { error: "not_bonded", message: "You don't have a life-partner ring to set down." };
	}
	if (!involves(record, userId)) {
		return { error: "not_partner", message: "That ring isn't yours." };
	}
	return {
		record: { ...record, status: "broken" },
		message: "The carrot ring is set on the moss. You can offer it again later.",
	};
}

function partneredWith(records, userId) {
	return activeBonds(records).find((row) => row.status === "bonded" && involves(row, userId)) || null;
}

function emptyTree() {
	return { drops: 0, streak: 0, lastWatered: null, zone: ZONES[0].name };
}

function waterTree(tree, now, { partnered = false } = {}) {
	const current = tree || emptyTree();
	const day = utcDay(now);
	const last = current.lastWatered ? utcDay(new Date(current.lastWatered).getTime()) : null;
	if (last === day) {
		return {
			error: "already_watered",
			message: "You already watered today. The soil needs a nap before another sprinkle.",
		};
	}
	const streak = last === day - 1 ? current.streak + 1 : 1;
	let bonus = 0;
	if (streak >= 3) bonus += 1;
	if (streak >= 7) bonus += 1;
	if (partnered) bonus += 1;
	const gained = 1 + bonus;
	const drops = current.drops + gained;
	const zone = zoneFor(drops);
	const unlocked = zone.name !== current.zone;
	const bits = [`🥕 The love tree drank. **+${gained}** drop${gained === 1 ? "" : "s"} (streak ${streak}).`];
	if (partnered) bits.push("Your ring partner's paw helped.");
	if (streak >= 3) bits.push("Streak bonus for showing up.");
	if (unlocked) bits.push(`A new zone opened: **${zone.name}**.`);
	return {
		tree: {
			...current,
			drops,
			streak,
			lastWatered: new Date(now),
			zone: zone.name,
		},
		gained,
		unlocked,
		message: bits.join(" "),
	};
}

function treeStatus(tree, partnered) {
	const current = tree || emptyTree();
	const next = ZONES.find((zone) => zone.min > current.drops);
	const nextLine = next
		? `Next zone **${next.name}** at ${next.min} drops.`
		: "Every zone is open. The moonlit serverstash is home.";
	return `🐰 **Love tree**\nZone: **${current.zone}**\nDrops: **${current.drops}** · streak **${current.streak}**\nRing bonus: ${partnered ? "yes" : "no"}\n${nextLine}\nWater once a day with \`c.lovetree water\`.`;
}

function composeLetter({ fromId, toId, kind, body }) {
	if (!toId) return { error: "who", message: "Mention the bunny who should find this in their mailbox." };
	if (fromId === toId) return { error: "self", message: "You can't mail a letter to your own burrow." };
	if (kind !== "love" && kind !== "christmas") {
		return { error: "kind", message: "Letters here are `love` or `christmas`." };
	}
	const text = String(body || "").trim();
	if (!text) return { error: "empty", message: "The letter needs a few words." };
	if (text.length > 500) return { error: "long", message: "Keep the letter to 500 characters. Paws get tired." };
	return {
		letter: { fromId, toId, kind, body: text },
		message: kind === "christmas"
			? "A christmas card is tucked into their mailbox, carrot-stamped."
			: "A love letter is tucked into their mailbox.",
	};
}

function parseMailArgs(args, mentionedId) {
	const head = String(args[0] || "").toLowerCase();
	if (!head || head === "help") return { action: "help" };
	if (head === "box" || head === "mailbox") return { action: "box" };
	if (head === "read") return { action: "read", id: args[1] || "" };
	let kind = "love";
	let rest = args;
	if (head === "send") rest = args.slice(1);
	const kindWord = String(rest[0] || "").toLowerCase();
	if (kindWord === "love" || kindWord === "christmas") {
		kind = kindWord;
		rest = rest.slice(1);
	} else if (head === "love" || head === "christmas") {
		kind = head;
		rest = args.slice(1);
	}
	const body = rest.join(" ").replace(/<@!?\d+>/g, "").trim();
	return { action: "send", kind, toId: mentionedId || null, body };
}

function markRead(letter, readerId, now = Date.now()) {
	if (!letter) return { error: "missing", message: "That letter isn't in the mailbox." };
	if (letter.toId !== readerId) {
		return { error: "not_yours", message: "That letter isn't addressed to your burrow." };
	}
	return {
		letter: { ...letter, readAt: letter.readAt || new Date(now) },
		message: letter.body,
	};
}

module.exports = {
	ZONES,
	utcDay,
	zoneFor,
	orderedPair,
	offerRing,
	respondRing,
	breakRing,
	partneredWith,
	involves,
	emptyTree,
	waterTree,
	treeStatus,
	composeLetter,
	parseMailArgs,
	markRead,
};
