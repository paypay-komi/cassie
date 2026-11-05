const { DAY_SECONDS } = require("./constants");
const {
	addDays,
	isGraceActive,
	streakKeyFor,
	tenureSeconds,
	toDate,
} = require("./time");

function baseState(guildId, userId) {
	return {
		guildId,
		userId,
		streak: 0,
		longestStreak: 0,
		totalBoosts: 0,
		isBoosting: false,
		currentPeriodStart: null,
		observedSince: null,
		lastPremiumSince: null,
		inactiveSince: null,
		graceUntil: null,
		carriedTenureSeconds: 0,
		streakKey: null,
		lastBoostAt: null,
		lastEventAt: null,
		lastEventType: null,
		lastReconciledAt: null,
		lastError: null,
		needsReconcile: false,
	};
}

function currentTenureSeconds(state, now) {
	return tenureSeconds(state, now);
}

function withTenure(data, state, now) {
	const seconds = currentTenureSeconds({ ...state, ...data }, now);
	const days = Math.floor(seconds / DAY_SECONDS);
	return {
		...data,
		streak: days,
		longestStreak: Math.max(
			Number(state?.longestStreak) || 0,
			Number(data.longestStreak) || 0,
			days,
		),
	};
}

function planTransition({ guildId, userId, state, premiumSince, now = new Date(), graceDays = 1 }) {
	const previous = { ...baseState(guildId, userId), ...(state || {}) };
	const start = toDate(premiumSince);
	const active = Boolean(start);
	const wasActive = previous.isBoosting === true;
	const timestamp = toDate(now) || new Date();
	const grace = Math.max(0, Number(graceDays) || 0);

	if (active && !wasActive) {
		const canResume =
			Boolean(previous.streakKey) &&
			Boolean(toDate(previous.currentPeriodStart)) &&
			isGraceActive(previous, timestamp);
		const carried = canResume
			? Math.max(0, Number(previous.carriedTenureSeconds) || 0)
			: 0;
		const eventType = canResume ? "boost_resume" : "boost_start";
		const data = {
			isBoosting: true,
			currentPeriodStart: start,
			observedSince: canResume
				? previous.observedSince || timestamp
				: timestamp,
			lastPremiumSince: start,
			inactiveSince: null,
			graceUntil: null,
			carriedTenureSeconds: carried,
			streakKey: canResume
				? previous.streakKey
				: streakKeyFor(start) || timestamp.toISOString(),
			totalBoosts: Math.max(1, (Number(previous.totalBoosts) || 0) + 1),
			lastBoostAt: timestamp,
			lastEventAt: timestamp,
			lastEventType: eventType,
			lastReconciledAt: timestamp,
			lastError: null,
			needsReconcile: false,
		};
		return {
			action: canResume ? "resume" : "start",
			eventType,
			eventKey: `${eventType}:${userId}:${start.toISOString()}`,
			previous,
			data: withTenure(data, previous, timestamp),
		};
	}

	if (!active && wasActive) {
		const data = {
			isBoosting: false,
			inactiveSince: timestamp,
			graceUntil: addDays(timestamp, grace),
			carriedTenureSeconds: currentTenureSeconds(previous, timestamp),
			lastEventAt: timestamp,
			lastEventType: "boost_stop",
			lastReconciledAt: timestamp,
			lastError: null,
			needsReconcile: false,
		};
		const seconds = data.carriedTenureSeconds;
		const days = Math.floor(seconds / DAY_SECONDS);
		return {
			action: "stop",
			eventType: "boost_stop",
			eventKey: `boost_stop:${userId}:${toDate(previous.currentPeriodStart)?.toISOString() || timestamp.toISOString()}`,
			previous,
			data: {
				...data,
				streak: days,
				longestStreak: Math.max(
					Number(previous.longestStreak) || 0,
					days,
				),
			},
		};
	}

	if (active && wasActive) {
		const previousStart = toDate(previous.currentPeriodStart);
		if (previousStart && previousStart.getTime() !== start.getTime()) {
			const data = {
				isBoosting: true,
				currentPeriodStart: start,
				observedSince: timestamp,
				lastPremiumSince: start,
				inactiveSince: null,
				graceUntil: null,
				carriedTenureSeconds: 0,
				streakKey: streakKeyFor(start) || timestamp.toISOString(),
				totalBoosts: Math.max(1, (Number(previous.totalBoosts) || 0) + 1),
				lastBoostAt: timestamp,
				lastEventAt: timestamp,
				lastEventType: "boost_start",
				lastReconciledAt: timestamp,
				lastError: null,
				needsReconcile: false,
			};
			return {
				action: "start",
				eventType: "boost_start",
				eventKey: `boost_start:${userId}:${start.toISOString()}`,
				previous,
				data: withTenure(data, previous, timestamp),
			};
		}

		const data = withTenure(
			{
				isBoosting: true,
				currentPeriodStart: start,
				lastPremiumSince: start,
				totalBoosts: Math.max(0, Number(previous.totalBoosts) || 0),
				lastReconciledAt: timestamp,
				lastError: null,
				needsReconcile: false,
				streakKey:
					previous.streakKey ||
					streakKeyFor(start) ||
					timestamp.toISOString(),
			},
			previous,
			timestamp,
		);
		return {
			action: "none",
			eventType: null,
			eventKey: null,
			previous,
			data,
		};
	}

	const hasLegacyTenure = Boolean(
		previous.currentPeriodStart ||
			previous.streakKey ||
			Number(previous.streak) > 0 ||
			Number(previous.carriedTenureSeconds) > 0,
	);
	if (
		(previous.graceUntil && !isGraceActive(previous, timestamp)) ||
		(!previous.graceUntil && hasLegacyTenure)
	) {
		const data = {
			isBoosting: false,
			streak: 0,
			currentPeriodStart: null,
			observedSince: null,
			inactiveSince: null,
			graceUntil: null,
			carriedTenureSeconds: 0,
			streakKey: null,
			lastEventAt: timestamp,
			lastEventType: "streak_expired",
			lastReconciledAt: timestamp,
			lastError: null,
			needsReconcile: false,
		};
		return {
			action: "expire",
			eventType: "streak_expired",
			eventKey: `streak_expired:${userId}:${previous.streakKey || timestamp.toISOString()}`,
			previous,
			data,
		};
	}

	return {
		action: "none",
		eventType: null,
		eventKey: null,
		previous,
		data: {
			lastReconciledAt: timestamp,
			isBoosting: false,
			lastError: null,
			needsReconcile: false,
		},
	};
}

module.exports = { baseState, planTransition };




