"use strict";

class MathError extends Error {
	constructor(message) {
		super(message);
		this.name = "MathError";
	}
}

const FUNCS = {
	sqrt: Math.sqrt,
	abs: Math.abs,
	floor: Math.floor,
	ceil: Math.ceil,
	round: Math.round,
};

const CONSTS = { pi: Math.PI, e: Math.E };

/**
 * Evaluate a maths expression. Only numbers, + - * / % ** ^, parentheses,
 * and a short list of functions. No names from the surrounding program.
 * @param {string} input
 * @returns {number}
 */
function evaluate(input) {
	const src = String(input ?? "").trim();
	if (!src) throw new MathError("empty");
	if (src.length > 200) throw new MathError("too long");

	let i = 0;

	function peek() {
		return src[i];
	}

	function skip() {
		while (src[i] === " " || src[i] === "\t") i += 1;
	}

	function parseExpr() {
		let left = parseTerm();
		skip();
		while (peek() === "+" || peek() === "-") {
			const op = src[i];
			i += 1;
			const right = parseTerm();
			left = op === "+" ? left + right : left - right;
		}
		return left;
	}

	function parseTerm() {
		let left = parsePower();
		skip();
		while (peek() === "*" || peek() === "/" || peek() === "%") {
			const op = src[i];
			i += 1;
			const right = parsePower();
			if ((op === "/" || op === "%") && right === 0) throw new MathError("divide by zero");
			if (op === "*") left *= right;
			else if (op === "/") left /= right;
			else left %= right;
		}
		return left;
	}

	function parsePower() {
		const base = parseUnary();
		skip();
		if (src[i] === "*" && src[i + 1] === "*") {
			i += 2;
			return base ** parsePower();
		}
		if (src[i] === "^") {
			i += 1;
			return base ** parsePower();
		}
		return base;
	}

	function parseUnary() {
		skip();
		if (peek() === "+") {
			i += 1;
			return parseUnary();
		}
		if (peek() === "-") {
			i += 1;
			return -parseUnary();
		}
		return parsePrimary();
	}

	function parsePrimary() {
		skip();
		const c = peek();
		if (c === "(") {
			i += 1;
			const value = parseExpr();
			skip();
			if (src[i] !== ")") throw new MathError("missing )");
			i += 1;
			return value;
		}
		if (/[a-z]/i.test(c || "")) {
			const start = i;
			while (/[a-z]/i.test(src[i] || "")) i += 1;
			const name = src.slice(start, i).toLowerCase();
			skip();
			if (src[i] === "(") {
				const fn = FUNCS[name];
				if (!fn) throw new MathError(`unknown function ${name}`);
				i += 1;
				const arg = parseExpr();
				skip();
				if (src[i] !== ")") throw new MathError("missing )");
				i += 1;
				const out = fn(arg);
				if (!Number.isFinite(out)) throw new MathError("not a number");
				return out;
			}
			if (!Object.hasOwn(CONSTS, name)) throw new MathError(`unknown name ${name}`);
			return CONSTS[name];
		}
		if (!/[0-9.]/.test(c || "")) throw new MathError("bad token");
		const start = i;
		while (/[0-9.]/.test(src[i] || "")) i += 1;
		const num = Number(src.slice(start, i));
		if (!Number.isFinite(num)) throw new MathError("bad number");
		return num;
	}

	const value = parseExpr();
	skip();
	if (i !== src.length) throw new MathError("trailing junk");
	if (!Number.isFinite(value)) throw new MathError("not a number");
	return value;
}

function formatResult(value) {
	if (Number.isInteger(value)) return String(value);
	const text = value.toPrecision(12);
	return String(Number(text));
}

module.exports = { evaluate, formatResult, MathError };
