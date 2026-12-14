// Weekly and monthly hop buckets, highlight timing, and burrow-board lines.

function utcDate(date) {
	const d = date instanceof Date ? date : new Date(date);
	return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** ISO week key, e.g. 2026-W51. */
function weekKey(date) {
	const d = utcDate(date);
	const day = d.getUTCDay() || 7;
	d.setUTCDate(d.getUTCDate() + 4 - day);
	const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
	const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
	return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function monthKey(date) {
	const d = date instanceof Date ? date : new Date(date);
	return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function previousWeekKey(date) {
	const d = date instanceof Date ? date : new Date(date);
	return weekKey(new Date(d.getTime() - 7 * 86400000));
}

function previousMonthKey(date) {
	const d = date instanceof Date ? date : new Date(date);
	return monthKey(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)));
}

function asBig(n) {
	if (typeof n === "bigint") return n;
	const v = Math.max(0, Math.floor(Number(n) || 0));
	return BigInt(v);
}

/**
 * Move a member's weekly/monthly counters forward.
 * When the period key changes, the old total is kept on lastWeekly/lastMonthly
 * so the highlight can still see bunnies who already hopped this new period.
 */
function bumpPeriod(member, gain, now) {
	const add = asBig(gain);
	const wk = weekKey(now);
	const mo = monthKey(now);
	const prev = member || {};
	let weeklyXp = asBig(prev.weeklyXp);
	let lastWeeklyXp = asBig(prev.lastWeeklyXp);
	let lastWeeklyKey = prev.lastWeeklyKey || "";
	if ((prev.weeklyKey || "") !== wk) {
		if (prev.weeklyKey) {
			lastWeeklyKey = prev.weeklyKey;
			lastWeeklyXp = weeklyXp;
		}
		weeklyXp = add;
	} else {
		weeklyXp += add;
	}
	let monthlyXp = asBig(prev.monthlyXp);
	let lastMonthlyXp = asBig(prev.lastMonthlyXp);
	let lastMonthlyKey = prev.lastMonthlyKey || "";
	if ((prev.monthlyKey || "") !== mo) {
		if (prev.monthlyKey) {
			lastMonthlyKey = prev.monthlyKey;
			lastMonthlyXp = monthlyXp;
		}
		monthlyXp = add;
	} else {
		monthlyXp += add;
	}
	return {
		weeklyKey: wk,
		weeklyXp,
		lastWeeklyKey,
		lastWeeklyXp,
		monthlyKey: mo,
		monthlyXp,
		lastMonthlyKey,
		lastMonthlyXp,
	};
}

function scoreForPeriod(member, periodKey, which) {
	if (!member || !periodKey) return null;
	if (which === "monthly") {
		if (member.monthlyKey === periodKey) return asBig(member.monthlyXp);
		if (member.lastMonthlyKey === periodKey) return asBig(member.lastMonthlyXp);
		return null;
	}
	if (member.weeklyKey === periodKey) return asBig(member.weeklyXp);
	if (member.lastWeeklyKey === periodKey) return asBig(member.lastWeeklyXp);
	return null;
}

function rankPeriod(members, periodKey, which, limit = 10) {
	const rows = [];
	for (const member of members || []) {
		const xp = scoreForPeriod(member, periodKey, which);
		if (xp === null || xp <= 0n) continue;
		rows.push({ userId: member.userId, xp });
	}
	rows.sort((a, b) => (a.xp === b.xp ? 0 : a.xp < b.xp ? 1 : -1));
	return rows.slice(0, limit);
}

function highlightDue(lastPostedKey, periodKey, enabled) {
	if (!enabled) return false;
	if (!periodKey) return false;
	return lastPostedKey !== periodKey;
}

function formatBoard(title, rows, labelFor) {
	const lines = [`## ${title}`];
	if (!rows?.length) {
		lines.push("The burrow is quiet. Nobody has hops for this board yet.");
		return lines.join("\n");
	}
	rows.forEach((row, i) => {
		const name = labelFor ? labelFor(row) : row.userId;
		const xp = typeof row.xp === "bigint" ? row.xp.toString() : String(row.xp ?? row.level ?? "");
		const extra = row.detail ? ` — ${row.detail}` : "";
		lines.push(`**${i + 1}.** ${name} — ${xp}${extra}`);
	});
	return lines.join("\n");
}

function formatHighlight(which, periodKey, rows) {
	const title = which === "monthly"
		? `🌙 Monthly burrow board · ${periodKey}`
		: `📅 Weekly burrow board · ${periodKey}`;
	return formatBoard(title, rows, (row) => `<@${row.userId}>`);
}

module.exports = {
	weekKey,
	monthKey,
	previousWeekKey,
	previousMonthKey,
	bumpPeriod,
	scoreForPeriod,
	rankPeriod,
	highlightDue,
	formatBoard,
	formatHighlight,
};
