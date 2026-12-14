// Role colour, palettes, mass-role plans, nicknames, and reaction-role modes.

const PALETTES = {
	normal: [
		["Bunny Blush", 0xf4a7c3],
		["Carrot", 0xf5a142],
		["Clover", 0x57a639],
		["Sky Burrow", 0x7eb6ff],
		["Lilac", 0xc9a0dc],
		["Honey", 0xffd166],
		["Berry", 0xc23b22],
		["Moss", 0x6b8f71],
		["Cream", 0xfff1d0],
		["Ink", 0x2c2a4a],
		["Peach", 0xffcba4],
		["Seafoam", 0x7dcfb6],
		["Lavender", 0xb497bd],
		["Cherry", 0xe85d75],
		["Gold", 0xe6b325],
		["Slate", 0x6d7a8c],
		["Mint", 0x98d8c8],
		["Rose", 0xe7a0b0],
		["Cocoa", 0x7b4b3a],
		["Cloud", 0xd6e4f0],
	],
	pastel: [
		["Pastel Paw", 0xffd6e0],
		["Pastel Carrot", 0xffe0c2],
		["Pastel Mint", 0xd6f5e3],
		["Pastel Sky", 0xd6ecff],
		["Pastel Lilac", 0xe8d6ff],
		["Pastel Lemon", 0xfff6cc],
		["Pastel Aqua", 0xd4f4f2],
		["Pastel Peach", 0xffe5d4],
	],
	dark: [
		["Dark Burrow", 0x3b2f2f],
		["Dark Carrot", 0x8a4b08],
		["Dark Moss", 0x1e3a2f],
		["Dark Berry", 0x5c1a1b],
		["Dark Sea", 0x1b3a4b],
		["Dark Plum", 0x3d2b4a],
		["Dark Ink", 0x1a1a1a],
		["Dark Cocoa", 0x4a2c2a],
	],
};

function palette(name) {
	const key = String(name || "").toLowerCase();
	if (key === "normal" || key === "20") return { name: "normal", colors: PALETTES.normal };
	if (key === "pastel" || key === "8") return { name: "pastel", colors: PALETTES.pastel };
	if (key === "dark") return { name: "dark", colors: PALETTES.dark };
	return null;
}

function parseHex(input) {
	const m = String(input || "").trim().replace(/^#/, "");
	if (!/^[0-9a-fA-F]{6}$/.test(m)) return null;
	return parseInt(m, 16);
}

function hexText(n) {
	return `#${Number(n).toString(16).padStart(6, "0")}`;
}

const REACTION_MODES = new Set(["toggle", "group-lock", "persistent", "reverse"]);

function normalizeReactionMode(input) {
	const v = String(input || "").toLowerCase().replace(/\s+/g, "");
	if (v === "group" || v === "grouplock" || v === "lock") return "group-lock";
	if (REACTION_MODES.has(v)) return v;
	return null;
}

/**
 * What to add or remove when someone reacts.
 * "self" means the role tied to this emoji. siblings are the other roles
 * on the same message (group-lock).
 */
function planReaction({ mode, action, hasRole, siblingRoleIds = [] }) {
	const siblings = siblingRoleIds.filter(Boolean);
	if (mode === "toggle") {
		if (action === "add") return { add: hasRole ? [] : ["self"], remove: [] };
		return { add: [], remove: hasRole ? ["self"] : [] };
	}
	if (mode === "persistent") {
		if (action === "add") return { add: hasRole ? [] : ["self"], remove: [] };
		return { add: [], remove: [] };
	}
	if (mode === "reverse") {
		if (action === "add") return { add: [], remove: hasRole ? ["self"] : [] };
		return { add: hasRole ? [] : ["self"], remove: [] };
	}
	if (mode === "group-lock") {
		if (action === "remove") return { add: [], remove: hasRole ? ["self"] : [] };
		return { add: hasRole ? [] : ["self"], remove: siblings };
	}
	return null;
}

function planMassRole(members, roleId, mode) {
	const targets = [];
	for (const m of members || []) {
		if (m.bot || m.manageable === false) continue;
		const has = (m.roleIds || []).includes(roleId);
		if (mode === "add" && !has) targets.push(m.id);
		if (mode === "remove" && has) targets.push(m.id);
	}
	return targets;
}

function planNick(input) {
	const text = input == null ? "" : String(input).trim();
	if (!text || ["clear", "unset", "reset", "none", "off"].includes(text.toLowerCase())) {
		return { nick: null };
	}
	if (text.length > 32) {
		return { error: "Nicknames can be 32 characters. This one is too long for the burrow tag." };
	}
	return { nick: text };
}

function planRoleUpsert({ exists, name, color, hoist, mentionable }) {
	const clean = String(name || "").trim();
	if (!clean || clean.length > 100) {
		return { error: "Role names need 1 to 100 characters." };
	}
	return {
		action: exists ? "update" : "create",
		name: clean,
		color: color ?? undefined,
		hoist: Boolean(hoist),
		mentionable: Boolean(mentionable),
	};
}

function firstPlaceDiff(currentHolder, nextHolder) {
	if (!nextHolder) return { give: null, take: currentHolder || null };
	if (currentHolder === nextHolder) return { give: null, take: null };
	return { give: nextHolder, take: currentHolder || null };
}

module.exports = {
	PALETTES,
	palette,
	parseHex,
	hexText,
	normalizeReactionMode,
	planReaction,
	planMassRole,
	planNick,
	planRoleUpsert,
	firstPlaceDiff,
};
