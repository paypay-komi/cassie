// Community extras that sit beside Cassie's existing suggest, confess,
// giveaway, birthday, AFK, and reminder commands.

const TRIVIA = {
	anime: [
		{ q: "Which studio made Spirited Away?", choices: ["Ghibli", "MAPPA", "Bones", "Kyoto Animation"], answer: 0 },
		{ q: "Totoro is a neighbor of which two sisters?", choices: ["Satsuki and Mei", "Nana and Hachi", "Aqua and Ruby", "Lain and Alice"], answer: 0 },
		{ q: "What food is a common anime lunch?", choices: ["Bento", "Pretzel", "Bagel", "Taco"], answer: 0 },
	],
	games: [
		{ q: "Which shape do you drop in Tetris?", choices: ["Tetromino", "Domino", "Hex", "Cube only"], answer: 0 },
		{ q: "Mario is known for jumping on?", choices: ["Goombas", "Chairs", "Clouds only", "Trains"], answer: 0 },
		{ q: "A heart container usually means?", choices: ["Health", "Speed", "Money", "Fog"], answer: 0 },
	],
	movies: [
		{ q: "A bunny with a blue jacket stars in?", choices: ["Zootopia", "Cars", "Up", "Brave"], answer: 0 },
		{ q: "The lion cub in The Lion King is?", choices: ["Simba", "Nemo", "Remy", "Bolt"], answer: 0 },
		{ q: "Which film is about toys that come alive?", choices: ["Toy Story", "Jaws", "Rocky", "Frozen"], answer: 0 },
	],
	flags: [
		{ q: "Which flag is a red circle on white?", choices: ["Japan", "France", "Brazil", "Kenya"], answer: 0 },
		{ q: "Which flag is a maple leaf?", choices: ["Canada", "Mexico", "Peru", "Chile"], answer: 0 },
		{ q: "Which flag has a union of stars and stripes?", choices: ["United States", "Greece", "Norway", "Japan"], answer: 0 },
	],
	culture: [
		{ q: "A burrow is a home for?", choices: ["Rabbits", "Eagles", "Whales", "Cacti"], answer: 0 },
		{ q: "Carrots are traditionally what color in stories?", choices: ["Orange", "Blue", "Silver", "Clear"], answer: 0 },
		{ q: "A binky is a rabbit's?", choices: ["Happy jump", "Nap", "Salad", "Hat"], answer: 0 },
	],
};

const NEKOS = {
	first_hop: { name: "First Hop", detail: "Used a burrow command" },
	trivia_carrot: { name: "Carrot Scholar", detail: "Answered five trivia questions" },
	script_bunny: { name: "Script Bunny", detail: "Ran a burrow script" },
	greeter: { name: "Welcome Whiskers", detail: "Set up a burrow greeting" },
	giver: { name: "Carrot Host", detail: "Started a burrow giveaway" },
};

function configAllowed(flags = {}) {
	return Boolean(flags.manageGuild || flags.administrator);
}

function reviewAllowed(flags = {}) {
	return Boolean(flags.manageMessages || flags.manageGuild || flags.administrator);
}

function birthdayAllowed({ userId, roleIds = [], rules } = {}) {
	if (!rules) return true;
	if ((rules.denyUserIds || []).includes(userId)) return false;
	if ((rules.denyRoleIds || []).some((id) => roleIds.includes(id))) return false;
	const allowUsers = rules.allowUserIds || [];
	const allowRoles = rules.allowRoleIds || [];
	if (!allowUsers.length && !allowRoles.length) return true;
	if (allowUsers.includes(userId)) return true;
	if (allowRoles.some((id) => roleIds.includes(id))) return true;
	return false;
}

function filterAfk(rows, { memberIds, ignoredChannels = [], channelId } = {}) {
	if (channelId && ignoredChannels.includes(channelId)) return [];
	const allowed = new Set(memberIds || []);
	return (rows || []).filter((row) => !allowed.size || allowed.has(row.userId));
}

function parsePreset(name, delaySec, message, readyCommand) {
	const clean = String(name || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32);
	const text = String(message || "").trim().slice(0, 300);
	const delay = Math.max(0, Math.min(60 * 60 * 24 * 30, Number(delaySec) || 0));
	if (!clean || !text) return { ok: false, error: "preset" };
	return { ok: true, name: clean, message: text, delaySec: delay, readyCommand: readyCommand ? String(readyCommand).slice(0, 40) : null };
}

function decideReview({ flags, response = "", allowEmpty = false } = {}, action) {
	if (!reviewAllowed(flags)) return { ok: false, reason: "you need Manage Messages to decide this" };
	if (action !== "approve" && action !== "deny") return { ok: false, reason: "approve or deny" };
	const note = String(response || "").trim().slice(0, 400);
	if (!note && !allowEmpty) return { ok: false, reason: "add a short response so the bunny knows why" };
	const fallback = action === "approve" ? "Approved." : "Not this time.";
	return { ok: true, status: action === "approve" ? "approved" : "denied", response: note || fallback };
}

function confessionBlocked(blocks, authorId, actorId) {
	return (blocks || []).some((row) => row.userId === authorId && row.blockedId === actorId);
}

function expandEntries(userIds, roleMap = {}, bonuses = []) {
	const pool = [];
	for (const userId of userIds || []) {
		let weight = 1;
		const roles = new Set(roleMap[userId] || []);
		for (const bonus of bonuses || []) {
			const extra = Math.max(0, Math.min(10, Number(bonus.extra) || 0));
			if (bonus.roleId && roles.has(bonus.roleId)) weight += extra;
		}
		for (let i = 0; i < weight; i++) pool.push(userId);
	}
	return pool;
}

function drawWinners(pool, count, random = Math.random) {
	const remaining = [...pool];
	const winners = [];
	const n = Math.max(0, Math.min(remaining.length, Number(count) || 0));
	while (winners.length < n && remaining.length) {
		const roll = typeof random === "function" ? random() : Number(random);
		const index = Math.min(remaining.length - 1, Math.max(0, Math.floor(roll * remaining.length)));
		const id = remaining[index];
		winners.push(id);
		for (let i = remaining.length - 1; i >= 0; i--) {
			if (remaining[i] === id) remaining.splice(i, 1);
		}
	}
	return winners;
}

function publicSlug(random = Math.random) {
	const alphabet = "abcdefghijkmnopqrstuvwxyz23456789";
	let slug = "";
	for (let i = 0; i < 8; i++) {
		const roll = typeof random === "function" ? random() : Number(random);
		slug += alphabet[Math.floor(roll * alphabet.length) % alphabet.length];
	}
	return slug;
}

function escapeHtml(value) {
	return String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

function publicPage({ prize, host, endsAt, entries, winners = [], ended = false } = {}) {
	const when = endsAt ? new Date(endsAt).toUTCString() : "soon";
	const who = winners.length ? winners.map((id) => escapeHtml(id)).join(", ") : "no winners yet";
	return `<!doctype html><html><head><meta charset="utf-8"><title>Burrow giveaway</title>
<style>body{font-family:Georgia,serif;background:#1c1418;color:#fff6f8;margin:0;padding:48px}main{max-width:640px;margin:auto}h1{color:#f2a7c3}</style>
</head><body><main><p>(\\_/)<br>(='.'=)<br>(")_(")</p>
<h1>${escapeHtml(prize || "A carrot")}</h1>
<p>Host ${escapeHtml(host || "a bunny")} · ${ended ? "ended" : "hops until"} ${escapeHtml(when)}</p>
<p>${Number(entries) || 0} paws entered.</p>
<p>Winners: ${who}</p></main></body></html>`;
}

function prizeGrants(row, winnerIds) {
	if (!row || row.prizeKind === "text") return [];
	return (winnerIds || []).map((userId) => ({
		userId,
		kind: row.prizeKind,
		amount: row.prizeKind === "carrots" ? Number(row.prizeAmount) || 0 : 0,
		itemName: row.itemName || null,
	}));
}

function triviaQuestion(category, index = 0) {
	const bank = TRIVIA[category] || TRIVIA.anime;
	const item = bank[Math.abs(Number(index) || 0) % bank.length];
	return { category: TRIVIA[category] ? category : "anime", ...item };
}

function gradeTrivia(question, choice) {
	const picked = Number(choice);
	return { correct: picked === question.answer, picked };
}

function triviaBoard(rows) {
	return [...(rows || [])].sort((a, b) => b.score - a.score || a.userId.localeCompare(b.userId)).slice(0, 10);
}

function formatNekos(keys) {
	const names = (keys || []).map((key) => NEKOS[key]?.name || NEKOS[key?.key]?.name).filter(Boolean);
	if (!names.length) return null;
	return `**Nekos:** ${names.join(", ")}`;
}

function birthdayRolePlan({ todayIds, holders, rules, userRoles = {} }) {
	const roleId = rules?.birthdayRoleId;
	if (!roleId) return { add: [], remove: [] };
	const allowed = new Set((todayIds || []).filter((userId) => birthdayAllowed({
		userId,
		roleIds: userRoles[userId] || [],
		rules,
	})));
	const holding = new Set(holders || []);
	return {
		add: [...allowed].filter((id) => !holding.has(id)),
		remove: [...holding].filter((id) => !allowed.has(id)),
	};
}

module.exports = {
	TRIVIA,
	NEKOS,
	configAllowed,
	reviewAllowed,
	birthdayAllowed,
	filterAfk,
	parsePreset,
	decideReview,
	confessionBlocked,
	expandEntries,
	drawWinners,
	publicSlug,
	escapeHtml,
	publicPage,
	prizeGrants,
	triviaQuestion,
	gradeTrivia,
	triviaBoard,
	formatNekos,
	birthdayRolePlan,
};
