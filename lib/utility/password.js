"use strict";

const crypto = require("crypto");

const SETS = {
	lower: "abcdefghijkmnopqrstuvwxyz",
	upper: "ABCDEFGHJKLMNPQRSTUVWXYZ",
	digits: "23456789",
	symbols: "!@#$%^&*_-+=?",
};

function generatePassword({ length = 20, symbols = true } = {}) {
	const len = Number(length);
	if (!Number.isInteger(len) || len < 8 || len > 128) {
		const error = new Error("length");
		error.code = "length";
		throw error;
	}
	const pools = [SETS.lower, SETS.upper, SETS.digits];
	if (symbols) pools.push(SETS.symbols);
	const all = pools.join("");
	const chars = pools.map((pool) => pool[crypto.randomInt(pool.length)]);
	while (chars.length < len) chars.push(all[crypto.randomInt(all.length)]);
	for (let i = chars.length - 1; i > 0; i -= 1) {
		const j = crypto.randomInt(i + 1);
		[chars[i], chars[j]] = [chars[j], chars[i]];
	}
	return chars.join("");
}

module.exports = { generatePassword, SETS };
