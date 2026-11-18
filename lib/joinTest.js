const tracker = require("./inviteTracker");
const { evaluateRequirement } = require("./roleRequirementEvaluator");
const { formatDuration } = require("./moderation");

function parseTargetId(input) {
	const value = String(input || "").trim();
	if (!value) return null;

	const mention = value.match(/^<@!?(\d+)>$/);
	if (mention) return mention[1];

	if (/^\d{17,20}$/.test(value)) return value;

	return null;
}

function escapeBackticks(value) {
	return String(value || "").replaceAll("`", "\\`");
}

function quote(text) {
	return String(text || "")
		.split("\n")
		.map((line) => `> ${line}`)
		.join("\n");
}

function roleLabel(role, roleId) {
	if (role?.toString) return role.toString();
	return `<@&${roleId}>`;
}

function formatVoice(seconds) {
	return seconds ? formatDuration(seconds) : "0s";
}

function buildWelcomePreview({
	config,
	member,
	inviterId,
	invites = 0,
	theme = null,
}) {
	const template =
		config?.message ||
		theme?.messages?.welcome ||
		tracker.DEFAULT_MESSAGE;

	return tracker.renderMessage(template, {
		user: member.toString(),
		userTag: member.user?.tag || member.user?.username || member.id,
		inviter: inviterId ? `<@${inviterId}>` : "Unknown",
		invites,
		guild: member.guild?.name || "",
		code: "test",
	});
}

function getAssignIssue({ role, me, canManageRoles }) {
	if (!role) return "the role no longer exists";
	if (role.managed) return "the role is managed by an integration";
	if (canManageRoles === false) return "I don't have Manage Roles";

	const highest = me?.roles?.highest;
	if (highest?.comparePositionTo) {
		if (highest.comparePositionTo(role) <= 0) {
			return "the role is above my highest role";
		}
	} else if (
		typeof role.position === "number" &&
		typeof highest?.position === "number" &&
		role.position >= highest.position
	) {
		return "the role is above my highest role";
	}

	return null;
}

function buildJoinTestReport({
	config,
	member,
	inviterId = null,
	invites = 0,
	requirements = [],
	activity = null,
	roles = null,
	me = null,
	canManageRoles = true,
	theme = null,
	evaluate = evaluateRequirement,
}) {
	const lines = [
		"## Join test preview",
		"-# Preview only. No welcome message was sent and no roles were changed.",
		"",
		"### Welcome",
	];

	if (!config?.channelId) {
		lines.push("**Channel:** not set - no welcome would be sent.");
	} else {
		lines.push(`**Channel:** <#${config.channelId}>`);
	}

	if (config && config.trackingEnabled === false) {
		lines.push("**Tracking:** off - no welcome would be sent.");
	}

	lines.push(
		`**Template:** ${config?.message ? "custom" : "default"}`,
		"**Message:**",
		quote(
			buildWelcomePreview({
				config,
				member,
				inviterId,
				invites,
				theme,
			}),
		),
		"",
		"### Auto roles",
	);

	if (!requirements.length) {
		lines.push("No auto roles configured.");
		return lines.join("\n").slice(0, 3900);
	}

	const joinedTimestamp =
		member.joinedTimestamp ?? member.joinedAt?.getTime() ?? Date.now();
	const progress = {
		messageCount: activity?.messageCount ?? 0,
		voiceSeconds: activity?.voiceSeconds ?? 0,
		daysInServer: Math.floor(
			(Date.now() - joinedTimestamp) / (1000 * 60 * 60 * 24),
		),
	};

	lines.push(
		`**Progress:** ${progress.messageCount} message(s), ${formatVoice(progress.voiceSeconds)} voice, ${progress.daysInServer} day(s) in server.`,
	);

	if (!activity) {
		lines.push(
			"-# No activity row yet, so message and voice counts are 0.",
		);
	}

	let eligible = 0;
	let already = 0;
	let missing = 0;
	let warnings = 0;
	const rows = [];

	for (const requirement of requirements) {
		const role = roles?.get?.(requirement.roleId) ?? null;
		const label = roleLabel(role, requirement.roleId);

		if (member.roles?.cache?.has?.(requirement.roleId)) {
			already++;
			rows.push(`- **Already has:** ${label}`);
			continue;
		}

		let meets = false;
		let error = null;
		try {
			meets = Boolean(evaluate(requirement.ast, progress));
		} catch (err) {
			error = err;
		}

		if (error) {
			missing++;
			rows.push(
				`- **Invalid requirement:** ${label} - ${error.message}`,
			);
			continue;
		}

		if (!meets) {
			missing++;
			rows.push(
				`- **Not eligible:** ${label} - \`${escapeBackticks(requirement.expression)}\``,
			);
			continue;
		}

		eligible++;
		const issue = getAssignIssue({ role, me, canManageRoles });
		if (issue) {
			warnings++;
			rows.push(
				`- **Warning:** ${label} - matches, but ${issue}.`,
			);
		} else {
			rows.push(`- **Would add:** ${label}`);
		}
	}

	lines.push(
		`**Results:** ${eligible} eligible, ${already} already assigned, ${missing} not eligible.`,
	);

	if (warnings) {
		lines.push(
			`**Warnings:** ${warnings} eligible role(s) cannot be assigned right now.`,
		);
	}

	lines.push("", ...rows);
	return lines.join("\n").slice(0, 3900);
}

module.exports = {
	parseTargetId,
	buildWelcomePreview,
	buildJoinTestReport,
	getAssignIssue,
};
