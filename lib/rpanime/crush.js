const { normalizeTitle, titleKey, monthKey, isSketchy, safeImageUrl } = require("./text");

const PAGE_SIZE = 10;

function guildBoardText() {
	return "That board lives in a server burrow. Hop into a server and try again. 🐰";
}

function boardAsleepText() {
	return "The burrow board isn't awake right now. Try again in a minute. 🐰";
}

function planVote({ guildId, userId, kind, name, now = new Date(), imageUrl = "" }) {
	if (!guildId) return { ok: false, error: "guild", text: guildBoardText() };
	if (kind !== "waifu" && kind !== "husbando") {
		return { ok: false, error: "kind", text: "That board isn't one I keep. 🐰" };
	}
	const clean = normalizeTitle(name);
	if (clean.length < 2) {
		return { ok: false, error: "name", text: "Give a name to pin. Two characters at least. 🥕" };
	}
	if (clean.length > 80) {
		return { ok: false, error: "name", text: "That name is too long for the board. Keep it under 80 characters." };
	}
	if (isSketchy(clean)) {
		return { ok: false, error: "sketchy", text: "That name isn't one I'll pin on the board. 🐰" };
	}
	return {
		ok: true,
		row: {
			guildId,
			userId,
			kind,
			name: clean,
			nameKey: titleKey(clean),
			monthKey: monthKey(now),
			imageUrl: safeImageUrl(imageUrl) || "",
		},
	};
}

function applyVote(votes, row) {
	const next = (votes || []).filter((vote) => !(
		vote.guildId === row.guildId
		&& vote.userId === row.userId
		&& vote.monthKey === row.monthKey
		&& vote.kind === row.kind
	));
	next.push(row);
	return next;
}

function rankBoard(votes, { guildId, kind, month, page = 0, pageSize = PAGE_SIZE }) {
	const relevant = (votes || []).filter((vote) => (
		vote.guildId === guildId && vote.kind === kind && vote.monthKey === month
	));
	const map = new Map();
	for (const vote of relevant) {
		const current = map.get(vote.nameKey) || { name: vote.name, nameKey: vote.nameKey, count: 0 };
		current.count += 1;
		map.set(vote.nameKey, current);
	}
	const all = [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
	const pages = Math.max(1, Math.ceil(all.length / pageSize));
	const safePage = Math.min(Math.max(0, page), pages - 1);
	const rows = all.slice(safePage * pageSize, safePage * pageSize + pageSize);
	return {
		rows,
		total: all.length,
		page: safePage,
		pages,
		hasNext: safePage + 1 < pages,
		hasPrev: safePage > 0,
	};
}

function boardTitle(kind) {
	return kind === "husbando" ? "Husbando burrow board" : "Waifu burrow board";
}

function renderRank(board, { kind, month }) {
	const title = boardTitle(kind);
	if (!board.total) {
		return `## ${title}\nNo votes in this burrow for ${month} yet. Pin someone with \`c.rp${kind} vote\`. 🐰`;
	}
	const lines = board.rows.map((row, index) => {
		const place = board.page * PAGE_SIZE + index + 1;
		const hops = row.count === 1 ? "hop" : "hops";
		return `**${place}.** ${row.name} — ${row.count} ${hops}`;
	});
	return [
		`## ${title}`,
		month,
		...lines,
		"-# One vote per bunny each month. Voting again moves your hop. 🥕",
	].join("\n");
}

function renderMine(vote, kind) {
	if (!vote) return `You haven't pinned a ${kind} this month. \`c.rp${kind} vote <name>\` 🐰`;
	return `Your ${kind} this month is **${vote.name}**. Hop again to change it. 🥕`;
}

function crushHelp(kind) {
	const noun = kind === "husbando" ? "husbando" : "waifu";
	return [
		`## ${noun[0].toUpperCase()}${noun.slice(1)} burrow`,
		`\`c.rp${noun} vote <name>\` pins your monthly hop.`,
		`\`c.rp${noun} rank\` shows the burrow board.`,
		`\`c.rp${noun} mine\` shows your hop.`,
		`\`c.rp${noun} search <name>\`, \`random\`, \`top\`, \`browse\``,
		"-# Search and top share the character shelf. The monthly board is this server's votes. 🐰",
	].join("\n");
}

async function saveVote(prisma, row) {
	return prisma.rpanimeCrushVote.upsert({
		where: {
			guildId_userId_monthKey_kind: {
				guildId: row.guildId,
				userId: row.userId,
				monthKey: row.monthKey,
				kind: row.kind,
			},
		},
		create: row,
		update: { name: row.name, nameKey: row.nameKey, imageUrl: row.imageUrl || "" },
	});
}

module.exports = {
	PAGE_SIZE,
	guildBoardText,
	boardAsleepText,
	planVote,
	applyVote,
	rankBoard,
	renderRank,
	renderMine,
	crushHelp,
	saveVote,
	monthKey,
};
