// No-code burrow functions. Steps compile from a short line language.

const { fillVars, conditionTrue, pickOne } = require("./script");

function compileSteps(text) {
	const lines = String(text || "").split(/\n| ;; /).map((line) => line.trim()).filter(Boolean);
	const root = [];
	const stack = [{ steps: root }];
	for (const line of lines) {
		const here = stack[stack.length - 1];
		const [op, ...rest] = line.split(/\s+/);
		const tail = rest.join(" ");
		const word = op.toLowerCase();
		if (word === "if") {
			const node = { op: "if", cond: tail, then: [], else: [] };
			here.steps.push(node);
			stack.push({ steps: node.then, node, inElse: false });
			continue;
		}
		if (word === "else") {
			const frame = stack[stack.length - 1];
			if (!frame?.node || frame.inElse) return { ok: false, error: "else" };
			frame.inElse = true;
			frame.steps = frame.node.else;
			continue;
		}
		if (word === "end") {
			if (stack.length === 1) return { ok: false, error: "end" };
			stack.pop();
			continue;
		}
		if (word === "repeat") {
			const times = Math.min(5, Math.max(1, Number(rest[0]) || 1));
			const node = { op: "repeat", times, steps: [] };
			here.steps.push(node);
			stack.push({ steps: node.steps });
			continue;
		}
		if (word === "send") here.steps.push({ op: "send", text: tail });
		else if (word === "addrole") here.steps.push({ op: "addrole", roleId: (rest[0] || "").replace(/\D/g, "") });
		else if (word === "removerole") here.steps.push({ op: "removerole", roleId: (rest[0] || "").replace(/\D/g, "") });
		else if (word === "coins") here.steps.push({ op: "coins", amount: Number(rest[0]) || 0 });
		else if (word === "memory" && rest[0] === "set") here.steps.push({ op: "memory", key: rest[1], value: rest.slice(2).join(" ") });
		else if (word === "random") here.steps.push({ op: "random", options: tail.split("|").map((part) => part.trim()).filter(Boolean) });
		else return { ok: false, error: "step", line };
	}
	if (stack.length !== 1) return { ok: false, error: "end" };
	return { ok: true, steps: root };
}

function runSteps(steps, ctx = {}, depth = 0) {
	if (depth > 4) return { ok: false, error: "deep", messages: [], effects: [] };
	const messages = [];
	const effects = [];
	const memory = { ...(ctx.memory || {}) };
	for (const step of steps || []) {
		if (step.op === "send") {
			messages.push(fillVars(step.text, { ...ctx, memory }));
		} else if (step.op === "addrole" && step.roleId) {
			effects.push({ type: "addrole", roleId: step.roleId });
		} else if (step.op === "removerole" && step.roleId) {
			effects.push({ type: "removerole", roleId: step.roleId });
		} else if (step.op === "coins") {
			const amount = Math.max(-100000, Math.min(100000, Number(step.amount) || 0));
			if (amount) effects.push({ type: "coins", amount });
		} else if (step.op === "memory" && step.key) {
			memory[step.key] = fillVars(step.value || "", { ...ctx, memory });
			effects.push({ type: "memory", key: step.key, value: memory[step.key] });
		} else if (step.op === "random") {
			messages.push(pickOne(step.options, ctx.random));
		} else if (step.op === "if") {
			const branch = conditionTrue(step.cond, ctx) ? step.then : step.else;
			const inner = runSteps(branch, { ...ctx, memory }, depth + 1);
			if (!inner.ok) return inner;
			messages.push(...inner.messages);
			effects.push(...inner.effects);
			Object.assign(memory, inner.memory);
		} else if (step.op === "repeat") {
			const times = Math.min(5, Math.max(1, Number(step.times) || 1));
			for (let n = 0; n < times; n++) {
				const inner = runSteps(step.steps, { ...ctx, memory }, depth + 1);
				if (!inner.ok) return inner;
				messages.push(...inner.messages);
				effects.push(...inner.effects);
				Object.assign(memory, inner.memory);
			}
		}
	}
	return { ok: true, messages, effects, memory };
}

module.exports = { compileSteps, runSteps };
