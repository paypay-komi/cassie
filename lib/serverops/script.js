// Tiny burrow script: variables, embeds, if/else, math, and random pick.
// Side effects are a separate object so they stay explicit.

function evalMath(input) {
	const s = String(input || "").replace(/\s+/g, "");
	if (!s || !/^[\d.+\-*/()]+$/.test(s)) return { ok: false, error: "math" };
	let i = 0;
	function parseExpr() {
		let left = parseTerm();
		while (s[i] === "+" || s[i] === "-") {
			const op = s[i++];
			const right = parseTerm();
			left = op === "+" ? left + right : left - right;
		}
		return left;
	}
	function parseTerm() {
		let left = parseFactor();
		while (s[i] === "*" || s[i] === "/") {
			const op = s[i++];
			const right = parseFactor();
			if (op === "/" && right === 0) return NaN;
			left = op === "*" ? left * right : left / right;
		}
		return left;
	}
	function parseFactor() {
		if (s[i] === "+") { i++; return parseFactor(); }
		if (s[i] === "-") { i++; return -parseFactor(); }
		if (s[i] === "(") {
			i++;
			const value = parseExpr();
			if (s[i] !== ")") throw new Error("paren");
			i++;
			return value;
		}
		const start = i;
		while (i < s.length && /[\d.]/.test(s[i])) i++;
		if (start === i) throw new Error("num");
		return Number(s.slice(start, i));
	}
	try {
		const value = parseExpr();
		if (i !== s.length || !Number.isFinite(value)) return { ok: false, error: "math" };
		return { ok: true, value: Math.round(value * 1000) / 1000 };
	} catch {
		return { ok: false, error: "math" };
	}
}

function pickOne(options, random = Math.random) {
	const list = (options || []).map((item) => String(item).trim()).filter(Boolean);
	if (!list.length) return "";
	const roll = typeof random === "function" ? random() : Number(random);
	const index = Math.min(list.length - 1, Math.max(0, Math.floor(roll * list.length)));
	return list[index];
}

function fillVars(text, ctx) {
	return String(text || "").replace(/\{([^{}]+)\}/g, (whole, token) => {
		const key = token.trim();
		if (key === "user") return ctx.username || "bunny";
		if (key === "mention") return ctx.userId ? `<@${ctx.userId}>` : "";
		if (key === "channel") return ctx.channelName || "channel";
		if (key === "guild") return ctx.guildName || "burrow";
		if (key.startsWith("math:")) {
			const math = evalMath(key.slice(5));
			return math.ok ? String(math.value) : whole;
		}
		if (key.startsWith("pick:")) return pickOne(key.slice(5).split("|"), ctx.random);
		if (key.startsWith("memory:")) return ctx.memory?.[key.slice(7)] ?? "";
		return whole;
	});
}

function conditionTrue(cond, ctx) {
	const parts = String(cond || "").trim().split(/\s+/);
	const kind = parts[0];
	const value = parts.slice(1).join(" ");
	if (kind === "role") return (ctx.roleIds || []).includes(value);
	if (kind === "channel") return ctx.channelId === value;
	if (kind === "user") return ctx.userId === value;
	if (kind === "perm") return (ctx.perms || []).includes(value);
	if (kind === "nsfw") return Boolean(ctx.nsfw);
	if (kind === "chance") {
		const pct = Number(value);
		const roll = (typeof ctx.random === "function" ? ctx.random() : 0) * 100;
		return Number.isFinite(pct) && roll < pct;
	}
	return false;
}

function runScript(body, ctx = {}) {
	const lines = String(body || "").split(/\n| ;; /).map((line) => line.trim()).filter((line) => line && !line.startsWith("//"));
	const messages = [];
	const stack = [];
	function active() {
		return stack.every((frame) => frame.show);
	}
	for (const line of lines) {
		const lower = line.toLowerCase();
		if (lower.startsWith("if ")) {
			const show = active() && conditionTrue(line.slice(3), ctx);
			stack.push({ show, elseUsed: false, parent: active() });
			continue;
		}
		if (lower === "else") {
			const frame = stack[stack.length - 1];
			if (!frame || frame.elseUsed) return { ok: false, error: "else", messages };
			frame.elseUsed = true;
			frame.show = frame.parent && !frame.show;
			continue;
		}
		if (lower === "end") {
			if (!stack.pop()) return { ok: false, error: "end", messages };
			continue;
		}
		if (!active()) continue;
		if (lower.startsWith("say ")) {
			messages.push({ type: "text", text: fillVars(line.slice(4), ctx) });
			continue;
		}
		if (lower.startsWith("embed ")) {
			const [title, description, footer] = line.slice(6).split("|").map((part) => fillVars(part || "", ctx).trim());
			messages.push({ type: "embed", title: title || "Burrow", description: description || "", footer: footer || "" });
			continue;
		}
		if (lower.startsWith("pick ")) {
			messages.push({ type: "text", text: pickOne(line.slice(5).split("|").map((part) => fillVars(part, ctx)), ctx.random) });
			continue;
		}
		if (lower.startsWith("math ")) {
			const math = evalMath(fillVars(line.slice(5), ctx));
			if (!math.ok) return { ok: false, error: "math", messages };
			messages.push({ type: "text", text: `🥕 ${math.value}` });
			continue;
		}
		return { ok: false, error: "line", messages, line };
	}
	if (stack.length) return { ok: false, error: "end", messages };
	return { ok: true, messages };
}

function gateRequirements(requirements = {}, ctx = {}) {
	const req = requirements || {};
	const roles = new Set(ctx.roleIds || []);
	if ((req.denyUsers || []).includes(ctx.userId)) return { ok: false, reason: "that bunny is on the deny list" };
	if ((req.denyRoles || []).some((id) => roles.has(id))) return { ok: false, reason: "a role on the deny list is holding this carrot" };
	if ((req.denyChannels || []).includes(ctx.channelId)) return { ok: false, reason: "this channel is on the deny list" };
	if ((req.allowUsers || []).length && !(req.allowUsers || []).includes(ctx.userId)) {
		return { ok: false, reason: "only listed bunnies can use this" };
	}
	if ((req.allowRoles || []).length && !(req.allowRoles || []).some((id) => roles.has(id))) {
		return { ok: false, reason: "you need an allowed role" };
	}
	if ((req.allowChannels || []).length && !(req.allowChannels || []).includes(ctx.channelId)) {
		return { ok: false, reason: "this carrot only grows in certain channels" };
	}
	if (req.permission && !(ctx.perms || []).includes(req.permission)) {
		return { ok: false, reason: `you need the ${req.permission} permission` };
	}
	if (req.nsfw && !ctx.nsfw) return { ok: false, reason: "that script is marked NSFW and this channel is not" };
	return { ok: true };
}

function cooldownReady(lastAt, cooldownSec, now = Date.now()) {
	const sec = Number(cooldownSec) || 0;
	if (sec <= 0) return { ok: true };
	if (!lastAt) return { ok: true };
	const next = new Date(lastAt).getTime() + sec * 1000;
	if (now >= next) return { ok: true };
	return { ok: false, next: new Date(next), reason: "that script is still cooling its paws" };
}

function parseEffects(text) {
	const tokens = String(text || "").split(/\s+/).filter(Boolean);
	const effects = { addRoles: [], removeRoles: [], react: null, purge: 0, redirect: null, deleteTrigger: false };
	for (let i = 0; i < tokens.length; i++) {
		const flag = tokens[i];
		const next = tokens[i + 1];
		if (flag === "--addrole" && next) { effects.addRoles.push(next.replace(/\D/g, "")); i++; }
		else if (flag === "--removerole" && next) { effects.removeRoles.push(next.replace(/\D/g, "")); i++; }
		else if (flag === "--react" && next) { effects.react = next; i++; }
		else if (flag === "--purge" && next) { effects.purge = Math.min(20, Math.max(0, Number(next) || 0)); i++; }
		else if (flag === "--redirect" && next) { effects.redirect = next.replace(/\D/g, ""); i++; }
		else if (flag === "--delete") effects.deleteTrigger = true;
	}
	effects.addRoles = effects.addRoles.filter(Boolean);
	effects.removeRoles = effects.removeRoles.filter(Boolean);
	return effects;
}

function parseRequirements(text) {
	const tokens = String(text || "").split(/\s+/).filter(Boolean);
	const req = { allowRoles: [], denyRoles: [], allowChannels: [], denyChannels: [], allowUsers: [], denyUsers: [], permission: null, nsfw: false };
	const snow = (value) => String(value || "").replace(/\D/g, "");
	for (let i = 0; i < tokens.length; i++) {
		const flag = tokens[i];
		const next = tokens[i + 1];
		if (flag === "--allowrole" && next) { req.allowRoles.push(snow(next)); i++; }
		else if (flag === "--denyrole" && next) { req.denyRoles.push(snow(next)); i++; }
		else if (flag === "--allowchannel" && next) { req.allowChannels.push(snow(next)); i++; }
		else if (flag === "--denychannel" && next) { req.denyChannels.push(snow(next)); i++; }
		else if (flag === "--allowuser" && next) { req.allowUsers.push(snow(next)); i++; }
		else if (flag === "--denyuser" && next) { req.denyUsers.push(snow(next)); i++; }
		else if (flag === "--perm" && next) { req.permission = next; i++; }
		else if (flag === "--nsfw") req.nsfw = true;
	}
	for (const key of ["allowRoles", "denyRoles", "allowChannels", "denyChannels", "allowUsers", "denyUsers"]) {
		req[key] = req[key].filter(Boolean);
	}
	return req;
}

module.exports = {
	evalMath,
	pickOne,
	fillVars,
	conditionTrue,
	runScript,
	gateRequirements,
	cooldownReady,
	parseEffects,
	parseRequirements,
};
