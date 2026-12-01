const { userMention, channelMention, roleMention } = require("discord.js");
const tracker = require("./inviteTracker");
const { evaluateRequirement } = require("./roleRequirementEvaluator");
const { formatDuration } = require("./moderation");
const { renderThemeMessage } = require("./themes");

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
	return `${roleMention(roleId)}`;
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
	const template = config?.message || tracker.DEFAULT_MESSAGE;

	return tracker.renderMessage(template, {
		user: member.toString(),
		userTag: member.user?.tag || member.user?.username || member.id,
		inviter: inviterId ? `${userMention(inviterId)}` : "Unknown",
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
	const msg = (key, vars) =>
		renderThemeMessage(theme || "default", key, vars);
	const lines = [
		msg("joinTestHeader"),
		msg("joinTestPreviewNote"),
		"",
		msg("joinTestWelcomeHeading"),
	];

	if (!config?.channelId) {
		lines.push(msg("joinTestChannelNotSet"));
	} else {
		lines.push(
			msg("joinTestChannel", { channel: `${channelMention(config.channelId)}` }),
		);
	}

	if (config && config.trackingEnabled === false) {
		lines.push(msg("joinTestTrackingOff"));
	}

	lines.push(
		msg("joinTestTemplate", {
			type: config?.message ? "custom" : "default",
		}),
		msg("joinTestMessage"),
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
		msg("joinTestAutoRolesHeading"),
	);

	if (!requirements.length) {
		lines.push(msg("joinTestNoAutoRoles"));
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
		msg("joinTestProgress", {
			messages: progress.messageCount,
			voice: formatVoice(progress.voiceSeconds),
			days: progress.daysInServer,
		}),
	);

	if (!activity) {
		lines.push(msg("joinTestNoActivity"));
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
		msg("joinTestResults", {
			eligible,
			already,
			missing,
		}),
	);

	if (warnings) {
		lines.push(
			msg("joinTestWarnings", {
				warnings,
			}),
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
