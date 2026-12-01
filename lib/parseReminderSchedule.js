const { DateTime, FixedOffsetZone } = require("luxon");
const parseTime = require("./parseTime");

const DEFAULT_HOUR = 9;
const DEFAULT_MINUTE = 0;
const RELATIVE_COMPONENT = /^(?:\d+(?:\.\d+)?|\d+\/\d+)[smhd]$/i;
const NUMBER_TOKEN = /^(?:\d+(?:\.\d+)?|\d+\/\d+)$/;
const WORD_UNITS = {
	second: "s",
	seconds: "s",
	sec: "s",
	secs: "s",
	minute: "m",
	minutes: "m",
	min: "m",
	mins: "m",
	hour: "h",
	hours: "h",
	hr: "h",
	hrs: "h",
	day: "d",
	days: "d",
};

const MONTHS = {
	jan: 1,
	january: 1,
	feb: 2,
	february: 2,
	mar: 3,
	march: 3,
	apr: 4,
	april: 4,
	may: 5,
	jun: 6,
	june: 6,
	jul: 7,
	july: 7,
	aug: 8,
	august: 8,
	sep: 9,
	sept: 9,
	september: 9,
	oct: 10,
	october: 10,
	nov: 11,
	november: 11,
	dec: 12,
	december: 12,
};

const USAGE_MESSAGE =
	"Please provide a reminder and a time. Examples: `c.reminders create Buy milk 10h 30m` or `c.reminders set October 1st cosplay rye pumpkin gif`.";
const MISSING_CONTENT_MESSAGE =
	"Please include reminder content after the date. Example: `c.reminders set October 1st cosplay rye pumpkin gif`.";
const INVALID_DATE_MESSAGE =
	"I couldn't understand that date. Use a relative time like `10m`, `2h`, or `1d`, or a date like `October 1st`, `October 1st 3pm`, or `2027-10-01`.";
const PAST_DATE_MESSAGE =
	"That date is in the past. Use a future date or a relative time like `10m`.";

function monthNumber(token) {
	if (!token) return null;
	const normalized = token.toLowerCase().replace(/[.,]$/, "");
	return MONTHS[normalized] || null;
}

function parseDay(token) {
	if (!token) return null;
	const match = token.match(/^(\d{1,2})(?:st|nd|rd|th)?,?$/i);
	if (!match) return null;
	const day = Number(match[1]);
	return day >= 1 && day <= 31 ? day : null;
}

function parseYear(token) {
	if (!token) return null;
	const match = token.match(/^(\d{4}),?$/);
	return match ? Number(match[1]) : null;
}

function to24Hour(hour, minute, meridiem) {
	if (meridiem) {
		if (hour < 1 || hour > 12) return null;
		const normalized = hour % 12;
		return {
			hour:
				meridiem.toLowerCase() === "pm"
					? normalized + 12
					: normalized,
			minute,
		};
	}
	if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
	return { hour, minute };
}

function parseTimeAt(tokens, index) {
	const token = tokens[index];
	if (!token) return null;

	const combined = token.match(/^(\d{1,2})(?::(\d{2}))?([ap]m)$/i);
	if (combined) {
		const parsed = to24Hour(
			Number(combined[1]),
			combined[2] === undefined ? 0 : Number(combined[2]),
			combined[3],
		);
		if (!parsed) return null;
		return { ...parsed, nextIndex: index + 1 };
	}

	const colon = token.match(/^(\d{1,2}):(\d{2})$/);
	if (colon) {
		const meridiem = tokens[index + 1];
		if (meridiem && /^(am|pm)$/i.test(meridiem)) {
			const parsed = to24Hour(
				Number(colon[1]),
				Number(colon[2]),
				meridiem,
			);
			if (!parsed) return null;
			return { ...parsed, nextIndex: index + 2 };
		}
		const parsed = to24Hour(Number(colon[1]), Number(colon[2]), null);
		if (!parsed) return null;
		return { ...parsed, nextIndex: index + 1 };
	}

	const bare = token.match(/^(\d{1,2})$/);
	if (bare && tokens[index + 1] && /^(am|pm)$/i.test(tokens[index + 1])) {
		const parsed = to24Hour(
			Number(bare[1]),
			0,
			tokens[index + 1],
		);
		if (!parsed) return null;
		return { ...parsed, nextIndex: index + 2 };
	}

	return null;
}

function parseDateAt(tokens, index) {
	const token = tokens[index];
	if (!token) return null;

	const iso = token
		.replace(/,$/, "")
		.match(
			/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?$/,
		);
	if (iso) {
		const month = Number(iso[2]);
		const day = Number(iso[3]);
		if (month < 1 || month > 12 || day < 1 || day > 31) return null;
		if (iso[4] !== undefined) {
			const hour = Number(iso[4]);
			const minute = Number(iso[5]);
			if (hour > 23 || minute > 59) return null;
			return {
				year: Number(iso[1]),
				month,
				day,
				time: { hour, minute },
				nextIndex: index + 1,
			};
		}
		return {
			year: Number(iso[1]),
			month,
			day,
			time: null,
			nextIndex: index + 1,
		};
	}

	const monthFirst = monthNumber(token);
	if (monthFirst) {
		const day = parseDay(tokens[index + 1]);
		if (!day) return null;
		let cursor = index + 2;
		const year = parseYear(tokens[cursor]);
		if (year !== null) cursor++;
		return {
			year,
			month: monthFirst,
			day,
			time: null,
			nextIndex: cursor,
		};
	}

	const dayFirst = parseDay(token);
	if (!dayFirst) return null;
	const month = monthNumber(tokens[index + 1]);
	if (!month) return null;
	let cursor = index + 2;
	const year = parseYear(tokens[cursor]);
	if (year !== null) cursor++;
	return {
		year,
		month,
		day: dayFirst,
		time: null,
		nextIndex: cursor,
	};
}

function parseAbsolutePrefix(tokens) {
	let cursor = tokens[0] && tokens[0].toLowerCase() === "on" ? 1 : 0;
	const date = parseDateAt(tokens, cursor);
	if (!date) return null;
	cursor = date.nextIndex;

	let time = date.time;
	if (!time) {
		let timeCursor = cursor;
		if (tokens[timeCursor] && tokens[timeCursor].toLowerCase() === "at") {
			timeCursor++;
		}
		const parsedTime = parseTimeAt(tokens, timeCursor);
		if (parsedTime) {
			time = parsedTime;
			cursor = parsedTime.nextIndex;
		}
	}

	return {
		year: date.year,
		month: date.month,
		day: date.day,
		hour: time ? time.hour : DEFAULT_HOUR,
		minute: time ? time.minute : DEFAULT_MINUTE,
		usedDefaultTime: !time,
		content: tokens.slice(cursor).join(" ").trim(),
	};
}

function resolveZone(timezone) {
	if (typeof timezone === "string") {
		const candidate = timezone.trim();
		if (candidate && candidate !== "NONE") {
			const zone = DateTime.now().setZone(candidate);
			if (zone.isValid) return candidate;
		}
		return "utc";
	}

	if (timezone && typeof timezone === "object") {
		const candidate =
			typeof timezone.timeZoneString === "string"
				? timezone.timeZoneString.trim()
				: "";
		if (candidate && candidate !== "NONE") {
			const zone = DateTime.now().setZone(candidate);
			if (zone.isValid) return candidate;
		}
		if (Number.isFinite(timezone.minsOffset)) {
			return FixedOffsetZone.instance(timezone.minsOffset);
		}
	}

	return "utc";
}

function zoneLabel(zone) {
	if (typeof zone === "string") {
		return zone.toLowerCase() === "utc" ? "UTC" : zone;
	}
	return (zone && zone.name) || "UTC";
}

function buildScheduledDate(date, now, zone) {
	const nowZoned = DateTime.fromJSDate(now, { zone });
	const explicitYear = date.year !== null && date.year !== undefined;
	let year = explicitYear ? date.year : nowZoned.year;

	const make = (targetYear) =>
		DateTime.fromObject(
			{
				year: targetYear,
				month: date.month,
				day: date.day,
				hour: date.hour,
				minute: date.minute,
				second: 0,
				millisecond: 0,
			},
			{ zone },
		);

	let candidate = make(year);

	if (!candidate.isValid) {
		if (!explicitYear && date.month === 2 && date.day === 29) {
			for (let offset = 1; offset <= 8; offset++) {
				candidate = make(year + offset);
				if (candidate.isValid) break;
			}
		}
		if (!candidate.isValid) return { error: "invalid" };
	}

	if (explicitYear) {
		if (candidate.toMillis() <= nowZoned.toMillis()) {
			return { error: "past" };
		}
		return { value: candidate };
	}

	if (candidate.toMillis() <= nowZoned.toMillis()) {
		let nextYear = year + 1;
		candidate = make(nextYear);
		while (
			!candidate.isValid &&
			date.month === 2 &&
			date.day === 29
		) {
			nextYear++;
			candidate = make(nextYear);
		}
		if (!candidate.isValid) return { error: "invalid" };
	}

	return { value: candidate };
}

function parseRelativeReminder(tokens, now) {
	let start = tokens.length;
	while (start > 0 && RELATIVE_COMPONENT.test(tokens[start - 1])) {
		start--;
	}
	if (start === tokens.length) return null;

	const content = tokens.slice(0, start).join(" ").trim();
	const time = tokens.slice(start).join(" ");

	if (!content) {
		return {
			ok: false,
			code: "missing_content",
			message: MISSING_CONTENT_MESSAGE,
		};
	}

	const offset = parseTime(time);
	if (!offset) {
		return {
			ok: false,
			code: "invalid_date",
			message: INVALID_DATE_MESSAGE,
		};
	}

	return {
		ok: true,
		content,
		remindAt: new Date(now.getTime() + offset),
		usedDefaultTime: false,
		zoneLabel: null,
	};
}

function normalizeUnitTokens(tokens) {
	const result = [];
	for (let i = 0; i < tokens.length; i++) {
		const token = tokens[i];
		const attached = token.match(
			/^(\d+(?:\.\d+)?|\d+\/\d+)([a-z]+)$/i,
		);
		if (attached && WORD_UNITS[attached[2].toLowerCase()]) {
			result.push(`${attached[1]}${WORD_UNITS[attached[2].toLowerCase()]}`);
			continue;
		}
		const unit = WORD_UNITS[token.toLowerCase()];
		if (unit && NUMBER_TOKEN.test(result[result.length - 1] || "")) {
			result[result.length - 1] = `${result[result.length - 1]}${unit}`;
			continue;
		}
		result.push(token);
	}
	return result;
}

function parseReminderSchedule(args, options = {}) {
	const rawTokens = (Array.isArray(args) ? args : String(args || "").split(/\s+/))
		.map((token) => String(token).trim())
		.filter(Boolean);

	if (rawTokens.length === 0) {
		return {
			ok: false,
			code: "missing",
			message: USAGE_MESSAGE,
		};
	}

	const tokens = normalizeUnitTokens(rawTokens);

	const now = options.now instanceof Date ? options.now : new Date();

	// Natural language: "in 1 hour Buy milk" — strip leading "in"/"after" and
	// accept the duration either before or after the content.
	if (/^(?:in|after)$/i.test(tokens[0]) && tokens.length >= 2) {
		const rest = tokens.slice(1);
		let end = 0;
		while (end < rest.length && RELATIVE_COMPONENT.test(rest[end])) end++;
		const reordered =
			end > 0 ? [...rest.slice(end), ...rest.slice(0, end)] : rest;
		const natural = parseRelativeReminder(reordered, now);
		if (natural) return natural;
	}

	const absolute = parseAbsolutePrefix(tokens);

	if (absolute) {
		if (!absolute.content) {
			return {
				ok: false,
				code: "missing_content",
				message: MISSING_CONTENT_MESSAGE,
			};
		}

		const zone = resolveZone(options.timezone);
		const result = buildScheduledDate(absolute, now, zone);

		if (!result || result.error) {
			return {
				ok: false,
				code:
					result && result.error === "past"
						? "past_date"
						: "invalid_date",
				message:
					result && result.error === "past"
						? PAST_DATE_MESSAGE
						: INVALID_DATE_MESSAGE,
			};
		}

		return {
			ok: true,
			content: absolute.content,
			remindAt: result.value.toJSDate(),
			usedDefaultTime: absolute.usedDefaultTime,
			zoneLabel: zoneLabel(zone),
		};
	}

	const relative = parseRelativeReminder(tokens, now);
	if (relative) return relative;

	return {
		ok: false,
		code: "missing_date",
		message: INVALID_DATE_MESSAGE,
	};
}

module.exports = {
	parseReminderSchedule,
	resolveZone,
	DEFAULT_HOUR,
	DEFAULT_MINUTE,
};
