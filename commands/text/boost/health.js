const { PermissionsBitField ,
	userMention,
	channelMention,
	roleMention} = require("discord.js");
const {
	getGuildHealth,
	reconcileGuild,
	sweepGuild,
	retryGuild,
} = require("../../../lib/boost/service");
const {
	ensureGuildData,
} = require("../../../lib/boost/config");
const {
	reply,
	ok,
	fail,
	handleError,
} = require("../../../lib/boost/commandHelpers");

module.exports = {
	commandId: "2170460d-6f87-41e0-bb58-004cf8d211da",
	name: "health",
	description: "Check and repair boost tracking health",
	aliases: ["doctor"],
	parent: "boost",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		try {
			const prisma = message.client.db.prisma;
			const guild = message.guild;
			const action = String(args[0] || "show").toLowerCase();

			if (action === "reconcile" || action === "sync") {
				const result = await reconcileGuild({
					client: message.client,
					guild,
					full: true,
				});
				return ok(
					message,
					`## Reconciliation Complete\nProcessed **${result.processed}** members.${result.errors?.length ? `\n\nErrors: ${result.errors.slice(0, 5).join("; ")}` : ""}`,
				);
			}

			if (action === "sweep") {
				const result = await sweepGuild({
					client: message.client,
					guild,
				});
				return ok(
					message,
					`## Sweep Complete\nProcessed **${result.processed || 0}** members, retried **${result.retry?.retried || 0}** failed grants.${result.errors?.length ? `\n\nErrors: ${result.errors.slice(0, 5).join("; ")}` : ""}`,
				);
			}

			if (action === "retry") {
				const result = await retryGuild({
					client: message.client,
					guild,
				});
				return ok(
					message,
					`## Retry Complete\nRetried **${result.retried || 0}** grants.${result.errors?.length ? `\n\nErrors: ${result.errors.slice(0, 5).join("; ")}` : ""}`,
				);
			}

			if (action !== "show" && action !== "status") {
				return fail(
					message,
					"## Unknown Action\nUse `show`, `reconcile`, `sweep`, or `retry`.",
				);
			}

			const { config } = await ensureGuildData(prisma, guild.id);
			const health = await getGuildHealth(prisma, guild.id);
			const lines = [
				"## Boost Health",
				`**Tracked members:** ${health.tracked}`,
				`**Active boosters:** ${health.active}`,
				`**Needs reconcile:** ${health.needsReconcile}`,
				`**Failed grants:** ${health.failedGrants}`,
				`**Failed removals:** ${health.failedRemoves}`,
				`**Pending removals:** ${health.pendingRemoves}`,
				`**Pending awards:** ${health.pendingAwards}`,
				`**Failed awards:** ${health.failedAwards}`,
				`**Last reconcile:** ${config.lastReconciledAt ? `<t:${Math.floor(new Date(config.lastReconciledAt).getTime() / 1000)}:R>` : "never"}`,
			];
			if (config.lastReconcileError) {
				lines.push(`**Last reconcile error:** ${config.lastReconcileError}`);
			}
			if (health.errors.length) {
				lines.push(
					"",
					"**Recent errors:**",
					...health.errors.map(
						(item) =>
							`${userMention(item.userId)} - ${item.lastError}${item.needsReconcile ? " (needs reconcile)" : ""}`,
					),
				);
			}
			lines.push(
				"",
				"-# Run `c.boost health reconcile`, `sweep`, or `retry` to repair.",
			);
			return reply(message, lines.join("\n"), 0xf47fff);
		} catch (err) {
			return handleError(message, err);
		}
	},
};


