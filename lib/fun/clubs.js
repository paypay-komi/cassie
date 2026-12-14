const SKILLS = ["forage", "guard", "cheer"];
const SKILL_COST = 40;
const MAX_SKILL = 10;

function cleanName(name) {
	return String(name || "").trim().replace(/\s+/g, " ");
}

function nameKey(name) {
	return cleanName(name).toLowerCase();
}

function validName(name) {
	return /^[a-z0-9][a-z0-9 '-]{1,22}[a-z0-9]$/i.test(name) && name.length <= 24;
}

function emptySkills() {
	return { forage: 0, guard: 0, cheer: 0 };
}

function createClub({ name, ownerId, taken, alreadyInClub }) {
	const cleaned = cleanName(name);
	if (!validName(cleaned)) {
		return { error: "name", message: "Club names are 3–24 letters, numbers, spaces, or hyphens." };
	}
	if (taken) return { error: "taken", message: `**${cleaned}** already has a burrow here.` };
	if (alreadyInClub) return { error: "member", message: "You already belong to a club. Leave it before digging a new one." };
	return {
		club: { name: cleaned, nameKey: nameKey(cleaned), ownerId, bank: 0, skills: emptySkills() },
		member: { userId: ownerId, rank: "owner" },
		log: `${ownerId} dug the club burrow.`,
		message: `🐰 **${cleaned}** is open. You are the burrow keeper.`,
	};
}

function requestJoin({ userId, member, pending }) {
	if (member) return { error: "already", message: "You already have a club." };
	if (pending) return { error: "pending", message: "Your join request is already waiting." };
	return { ok: true, message: "Join request sent. An officer can accept it." };
}

function acceptRequest({ actor, request, targetInClub }) {
	if (!actor || (actor.rank !== "owner" && actor.rank !== "officer")) {
		return { error: "rank", message: "Only the keeper or an officer can accept requests." };
	}
	if (!request || request.status !== "pending") {
		return { error: "none", message: "That join request isn't waiting." };
	}
	if (targetInClub) return { error: "busy", message: "That bunny already joined another club." };
	return {
		member: { userId: request.userId, rank: "member" },
		request: { ...request, status: "accepted" },
		log: `${request.userId} was welcomed in.`,
		message: "Welcome to the burrow.",
	};
}

function denyRequest({ actor, request }) {
	if (!actor || (actor.rank !== "owner" && actor.rank !== "officer")) {
		return { error: "rank", message: "Only the keeper or an officer can turn a request down." };
	}
	if (!request || request.status !== "pending") {
		return { error: "none", message: "That join request isn't waiting." };
	}
	return { request: { ...request, status: "denied" }, message: "Request tucked away." };
}

function setRank({ actor, target, rank }) {
	if (!actor || actor.rank !== "owner") {
		return { error: "rank", message: "Only the burrow keeper can change ranks." };
	}
	if (!target) return { error: "missing", message: "That bunny isn't in the club." };
	if (target.userId === actor.userId) return { error: "self", message: "You can't change your own rank." };
	if (rank !== "officer" && rank !== "member") {
		return { error: "bad_rank", message: "Ranks you can set: officer or member." };
	}
	return {
		rank,
		log: `${target.userId} is now ${rank}.`,
		message: `Rank set to **${rank}**.`,
	};
}

function deposit({ member, profile, amount }) {
	if (!member) return { error: "not_member", message: "Join a club before tucking carrots into its bank." };
	if (!Number.isInteger(amount) || amount < 1) return { error: "amount", message: "Deposit a whole number of carrots." };
	if ((profile?.carrots || 0) < amount) return { error: "poor", message: "You don't have that many carrots." };
	return {
		carrots: profile.carrots - amount,
		bankDelta: amount,
		log: `Deposited ${amount} carrots.`,
		message: `Tucked **${amount}** carrots into the club bank.`,
	};
}

function withdraw({ member, bank, amount }) {
	if (!member || (member.rank !== "owner" && member.rank !== "officer")) {
		return { error: "rank", message: "Only the keeper or an officer can take carrots out." };
	}
	if (!Number.isInteger(amount) || amount < 1) return { error: "amount", message: "Withdraw a whole number of carrots." };
	if ((bank || 0) < amount) return { error: "short", message: "The club bank doesn't have that many carrots." };
	return {
		bankDelta: -amount,
		carrotsDelta: amount,
		log: `Withdrew ${amount} carrots.`,
		message: `Pulled **${amount}** carrots from the club bank.`,
	};
}

function normalizeItem(name) {
	return String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function addItem({ member, name, qty }) {
	if (!member) return { error: "not_member", message: "Only members can stock the storage." };
	const item = normalizeItem(name);
	if (!/^[a-z0-9][a-z0-9 -]{0,22}$/.test(item)) {
		return { error: "name", message: "Item names are short words, like `clover` or `fish bones`." };
	}
	const count = qty ?? 1;
	if (!Number.isInteger(count) || count < 1 || count > 99) {
		return { error: "qty", message: "Store between 1 and 99 at a time." };
	}
	return { name: item, qty: count, log: `Stored ${count} ${item}.`, message: `Stored **${count}** ${item}.` };
}

function takeItem({ member, have, qty }) {
	if (!member || (member.rank !== "owner" && member.rank !== "officer")) {
		return { error: "rank", message: "Only the keeper or an officer can take from storage." };
	}
	const count = qty ?? 1;
	if (!Number.isInteger(count) || count < 1) return { error: "qty", message: "Take a whole number." };
	if ((have || 0) < count) return { error: "short", message: "Storage doesn't have that many." };
	return { qty: count, message: `Took **${count}** from storage.` };
}

function trainSkill(club, member, skill) {
	if (!member || (member.rank !== "owner" && member.rank !== "officer")) {
		return { error: "rank", message: "Only the keeper or an officer can train club skills." };
	}
	if (!SKILLS.includes(skill)) {
		return { error: "skill", message: "Skills: forage, guard, cheer." };
	}
	const current = club.skills?.[skill] || 0;
	if (current >= MAX_SKILL) return { error: "max", message: `${skill} is already at ${MAX_SKILL}.` };
	if ((club.bank || 0) < SKILL_COST) {
		return { error: "poor", message: `Training costs **${SKILL_COST}** carrots from the club bank.` };
	}
	const skills = { ...emptySkills(), ...club.skills, [skill]: current + 1 };
	return {
		club: { ...club, bank: club.bank - SKILL_COST, skills },
		log: `Trained ${skill} to ${current + 1}.`,
		message: `**${skill}** is now **${current + 1}**. Forage adds carrots when members explore.`,
	};
}

function leave(member) {
	if (!member) return { error: "not_member", message: "You aren't in a club." };
	if (member.rank === "owner") {
		return { error: "owner", message: "The keeper has to `c.funclub disband` instead of leaving." };
	}
	return { ok: true, message: "You hopped out of the club." };
}

function disband(member) {
	if (!member || member.rank !== "owner") {
		return { error: "rank", message: "Only the burrow keeper can disband the club." };
	}
	return { ok: true, message: "The club burrow is filled in." };
}

function leaderboard(clubs) {
	return [...(clubs || [])]
		.sort((a, b) => b.bank - a.bank || a.name.localeCompare(b.name))
		.slice(0, 10);
}

function boardText(clubs) {
	const rows = leaderboard(clubs);
	if (!rows.length) return "No clubs in this burrow yet. `c.funclub create Name` digs the first one.";
	const lines = rows.map((club, index) => `${index + 1}. **${club.name}** — ${club.bank} carrots`);
	return `🐰 **Burrow board**\n${lines.join("\n")}`;
}

module.exports = {
	SKILLS,
	SKILL_COST,
	cleanName,
	nameKey,
	validName,
	emptySkills,
	createClub,
	requestJoin,
	acceptRequest,
	denyRequest,
	setRank,
	deposit,
	withdraw,
	addItem,
	takeItem,
	trainSkill,
	leave,
	disband,
	leaderboard,
	boardText,
};
