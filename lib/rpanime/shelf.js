const { normalizeTitle, titleKey } = require("./text");

const MAX_SHELF = 100;
const PAGE_SIZE = 8;

const STATUS_LABEL = {
	watching: "watching",
	reading: "reading",
	completed: "finished",
	planned: "on the pile",
	dropped: "set down",
	hold: "paused",
};

function parseKind(value) {
	const key = String(value || "").toLowerCase();
	if (key === "anime") return "ANIME";
	if (key === "manga") return "MANGA";
	return null;
}

function kindWord(kind) {
	return kind === "MANGA" ? "manga" : "anime";
}

/**
 * Watching and reading are the same pile, named for the shelf.
 * Anime that is "reading" becomes watching. Manga that is "watching" becomes reading.
 */
function canonicalStatus(kind, raw) {
	const key = String(raw || "").toLowerCase().replace(/[\s_]+/g, "");
	const map = {
		watching: "watching",
		reading: "reading",
		completed: "completed",
		complete: "completed",
		finished: "completed",
		planned: "planned",
		plan: "planned",
		dropped: "dropped",
		drop: "dropped",
		hold: "hold",
		held: "hold",
		onhold: "hold",
		paused: "hold",
	};
	let status = map[key] || null;
	if (!status) return null;
	if (kind === "ANIME" && status === "reading") status = "watching";
	if (kind === "MANGA" && status === "watching") status = "reading";
	return status;
}

function parseScore(raw) {
	if (!/^\d+$/.test(String(raw || "").trim())) return null;
	const score = Number(raw);
	if (score < 1 || score > 10) return null;
	return score;
}

function splitKindAndTitle(tokens) {
	const parts = (tokens || []).filter((part) => String(part || "").trim());
	if (parts.length > 1 && parseKind(parts[0])) {
		return { kind: parseKind(parts[0]), title: parts.slice(1).join(" ") };
	}
	return { kind: null, title: parts.join(" ") };
}

function findTitle(entries, title, kind) {
	const key = titleKey(title);
	if (key.length < 2) {
		return { ok: false, error: "title", text: "Give the title. Two characters at least. 🥕" };
	}
	const hits = (entries || []).filter((entry) => entry.titleKey === key && (!kind || entry.kind === kind));
	if (!hits.length) {
		return { ok: false, error: "missing", text: `**${normalizeTitle(title)}** isn't on your shelf.` };
	}
	if (hits.length > 1) {
		return {
			ok: false,
			error: "ambiguous",
			text: "That title is on both shelves. Add `anime` or `manga` before the title. 🐰",
		};
	}
	return { ok: true, entry: hits[0] };
}

function addToShelf(entries, { kind, title }) {
	const parsed = parseKind(kind);
	if (!parsed) {
		return {
			ok: false,
			error: "kind",
			text: "Say anime or manga. Example: `c.myshelf add anime Bunny Days`. 🐰",
		};
	}
	const clean = normalizeTitle(title);
	if (clean.length < 2) {
		return { ok: false, error: "title", text: "Give the title. Two characters at least. 🥕" };
	}
	if (clean.length > 120) {
		return { ok: false, error: "title", text: "That title is too long for the shelf. Keep it under 120 characters." };
	}
	const key = titleKey(clean);
	if ((entries || []).some((entry) => entry.kind === parsed && entry.titleKey === key)) {
		return {
			ok: false,
			error: "exists",
			text: `**${clean}** is already on your ${kindWord(parsed)} shelf.`,
		};
	}
	if ((entries || []).length >= MAX_SHELF) {
		return {
			ok: false,
			error: "full",
			text: "Your shelf is full (100). Take one off before pinning another. 🥕",
		};
	}
	return {
		ok: true,
		entry: { kind: parsed, title: clean, titleKey: key, status: "planned", score: null },
		text: `Pinned **${clean}** on your ${kindWord(parsed)} shelf, on the pile. 🥕`,
	};
}

function removeFromShelf(entries, { title, kind = null }) {
	const found = findTitle(entries, title, kind);
	if (!found.ok) return found;
	return {
		ok: true,
		entry: found.entry,
		text: `Took **${found.entry.title}** off your ${kindWord(found.entry.kind)} shelf.`,
	};
}

function setStatus(entries, { title, status, kind = null }) {
	const found = findTitle(entries, title, kind);
	if (!found.ok) return found;
	const canonical = canonicalStatus(found.entry.kind, status);
	if (!canonical) {
		return {
			ok: false,
			error: "status",
			text: "Status can be watching, reading, completed, planned, dropped, or hold.",
		};
	}
	return {
		ok: true,
		entry: { ...found.entry, status: canonical },
		text: `**${found.entry.title}** is now ${STATUS_LABEL[canonical]}. 🐰`,
	};
}

function setScore(entries, { title, score, kind = null }) {
	const found = findTitle(entries, title, kind);
	if (!found.ok) return found;
	const parsed = parseScore(score);
	if (!parsed) {
		return { ok: false, error: "score", text: "Scores are a 1 to 10 carrot scale. Example: `c.myshelf score 8 Bunny Days`." };
	}
	return {
		ok: true,
		entry: { ...found.entry, score: parsed },
		text: `**${found.entry.title}** gets ${parsed}/10 carrots. 🥕`,
	};
}

function renderShelf(entries, { page = 0, pageSize = PAGE_SIZE, kind = null } = {}) {
	const rows = (entries || [])
		.filter((entry) => !kind || entry.kind === kind)
		.slice()
		.sort((a, b) => a.kind.localeCompare(b.kind) || a.title.localeCompare(b.title));
	const pages = Math.max(1, Math.ceil(rows.length / pageSize));
	const safePage = Math.min(Math.max(0, page), pages - 1);
	const slice = rows.slice(safePage * pageSize, safePage * pageSize + pageSize);
	if (!rows.length) {
		const which = kind ? `${kindWord(kind)} ` : "";
		return {
			text: `Your ${which}shelf is empty. Pin one with \`c.myshelf add anime <title>\`. 🥕`,
			page: 0,
			pages: 1,
			hasNext: false,
			hasPrev: false,
			total: 0,
		};
	}
	const lines = slice.map((entry) => {
		const score = entry.score ? ` · ${entry.score}/10` : "";
		return `• **${entry.title}** · ${kindWord(entry.kind)} · ${STATUS_LABEL[entry.status] || entry.status}${score}`;
	});
	const heading = kind ? `Your ${kindWord(kind)} shelf` : "Your shelf";
	return {
		text: [`## ${heading}`, ...lines, `-# Page ${safePage + 1} of ${pages}. 🐰`].join("\n"),
		page: safePage,
		pages,
		hasNext: safePage + 1 < pages,
		hasPrev: safePage > 0,
		total: rows.length,
	};
}

function shelfHelp() {
	return [
		"## Burrow shelf",
		"`c.myshelf add anime <title>` or `add manga <title>`",
		"`c.myshelf show`, or `c.myshelf anime` / `manga`",
		"`c.myshelf status <watching|reading|completed|planned|dropped|hold> <title>`",
		"`c.myshelf score <1-10> <title>`",
		"`c.myshelf remove <title>`",
		"-# Your list follows you. One hundred pins, then the shelf is full. 🥕",
	].join("\n");
}

module.exports = {
	MAX_SHELF,
	PAGE_SIZE,
	STATUS_LABEL,
	parseKind,
	canonicalStatus,
	parseScore,
	splitKindAndTitle,
	addToShelf,
	removeFromShelf,
	setStatus,
	setScore,
	renderShelf,
	shelfHelp,
};
