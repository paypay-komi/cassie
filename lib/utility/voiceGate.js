"use strict";

const crypto = require("crypto");

const REGIONS = [
	"auto",
	"brazil",
	"hongkong",
	"india",
	"japan",
	"rotterdam",
	"singapore",
	"southafrica",
	"sydney",
	"us-central",
	"us-east",
	"us-south",
	"us-west",
];

const REGION_SET = new Set(REGIONS);

function normalizeRegion(input) {
	const raw = String(input || "").trim().toLowerCase().replace(/\s+/g, "-");
	const aliases = {
		"us-west-2": "us-west",
		"us-east-1": "us-east",
		us: "us-central",
		eu: "rotterdam",
		none: "auto",
		reset: "auto",
		automatic: "auto",
	};
	const name = aliases[raw] || raw;
	if (!REGION_SET.has(name)) return null;
	return name;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
	const hash = crypto.scryptSync(String(password), salt, 32).toString("hex");
	return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
	const parts = String(stored || "").split(":");
	if (parts.length !== 2) return false;
	const [salt, hash] = parts;
	let next;
	try {
		next = crypto.scryptSync(String(password), salt, 32);
	} catch {
		return false;
	}
	const prev = Buffer.from(hash, "hex");
	if (prev.length !== next.length) return false;
	return crypto.timingSafeEqual(prev, next);
}

/**
 * Staff always hop in. A deny always wins. A password, or a non-empty allow
 * list, means you have to be on the allow list.
 */
function joinDecision({ userId, allowUserIds = [], denyUserIds = [], isStaff = false, passwordSet = false }) {
	if (isStaff) return "allow";
	if (denyUserIds.includes(userId)) return "deny";
	if (passwordSet || allowUserIds.length > 0) {
		return allowUserIds.includes(userId) ? "allow" : "deny";
	}
	return "allow";
}

function voteNeeded(eligible) {
	const count = Math.max(0, Number(eligible) || 0);
	if (count <= 1) return 1;
	return Math.floor(count / 2) + 1;
}

function tallyVote({ yes = [], no = [], eligible, needed }) {
	const yesCount = new Set(yes).size;
	const noCount = new Set(no).size;
	const need = needed ?? voteNeeded(eligible);
	if (yesCount >= need) return "passed";
	const remaining = Math.max(0, eligible - yesCount - noCount);
	if (yesCount + remaining < need) return "failed";
	return "open";
}

function chargeDecision({ balance, cost, enabled }) {
	const price = Number(cost) || 0;
	if (!enabled || price <= 0) return { ok: false, reason: "off", charged: 0, cost: price, balance: balance || 0 };
	if (!Number.isFinite(balance) || balance < price) {
		return { ok: false, reason: "short", charged: 0, cost: price, balance: balance || 0 };
	}
	return { ok: true, charged: price, cost: price, balance };
}

function withUser(list, userId, add) {
	const next = new Set(list || []);
	if (add) next.add(userId);
	else next.delete(userId);
	return [...next];
}

module.exports = {
	REGIONS,
	normalizeRegion,
	hashPassword,
	verifyPassword,
	joinDecision,
	voteNeeded,
	tallyVote,
	chargeDecision,
	withUser,
};
