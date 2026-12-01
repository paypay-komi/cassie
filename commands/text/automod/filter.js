const { PermissionsBitField } = require("discord.js");
const { buildMessage } = require("../../../lib/v2Reply");
const automation = require("../../../lib/automation");
const automod = require("../../../lib/automod");
const automodNative = require("../../../lib/automodNative");
const crosschannel = require("../../../lib/crosschannel");
const FILTER_TYPES = [
	...automod.CORE_FILTER_TYPES,
	...automod.IMAGE_FILTER_TYPES,
];

module.exports = {

commandId: "0f038a8e-fd64-417a-8164-a8b915efdc61",
	name: "filter",
	parent: "automod",
	description: "Enable/configure an automod filter",
	usage: "automod filter <type> <on|off> [threshold] [warn,timeout|delete]",
	dmUse: false,
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const type = (args[0] || "").toLowerCase();

		if (!type || !FILTER_TYPES.includes(type)) {
			return message.reply(buildMessage("Filter types: " + FILTER_TYPES.join(", "), 0xe05252));
		}

		const cfg = await automation.ensureAutomodConfig(prisma, guild.id);
		const value = (args[1] || "").toLowerCase();
		if (!["on", "off", "true", "false", "yes", "no", "enable", "disable"].includes(value)) {
			return message.reply(buildMessage("Specify `on` or `off`.", 0xe05252));
		}
		const on = ["on", "true", "yes", "enable"].includes(value);

		if (type === crosschannel.FILTER_TYPE) {
			const overrides = { enabled: on };
			if (args[2])
				overrides.threshold = crosschannel.clampInt(args[2], 3, 1, 50);
			if (args[3]) {
				const requested = String(args[3])
					.split(",")
					.map((entry) => entry.trim().toLowerCase())
					.filter(Boolean);
				if (requested.length === 1 && requested[0] === "delete") {
					overrides.punishments = [];
					overrides.deleteMessage = true;
				} else {
					const error = automod.validateActions(requested);
					if (error)
						return message.reply(
							buildMessage(
								error + " Valid: " + automod.MEMBER_ACTIONS.join(", "),
								0xe05252,
							),
						);
					overrides.punishments = automod.normalizeActions(requested);
				}
			}
			await crosschannel.ensureCrosschannelFilter(
				prisma,
				guild.id,
				overrides,
			);
			if (on) {
				await prisma.automodConfig.update({
					where: { guildId: guild.id },
					data: { enabled: true },
				});
			}
			return message.reply(
				buildMessage(
					"**crosschannel** filter " +
						(on ? "enabled" : "disabled") +
						(on ? " and automod enabled." : "."),
					on ? 0x57f287 : 0xe05252,
				),
			);
		}

		if (type === "keyword" && on) {
			const existing = await prisma.automodFilter.findUnique({
				where: { configId_type: { configId: guild.id, type } },
			});
			if (!existing?.blacklisted?.length) {
				return message.reply(
					buildMessage(
						"Add at least one blocked word in the dashboard before enabling the keyword filter.",
						0xe05252,
					),
				);
			}
		}

		if (type === "mentions" && on) {
			const existing = await prisma.automodFilter.findUnique({
				where: { configId_type: { configId: guild.id, type } },
			});
			if (!existing?.protectedRoleIds?.length) {
				return message.reply(
					buildMessage(
						"Add at least one protected role with `automod mention add @role` before enabling the mention filter.",
						0xe05252,
					),
				);
			}
		}

		const defaultThreshold =
			type === "caps"
				? 10
				: type === "massmention" || type === "spam"
					? 5
					: type === "accountage"
						? 7
						: type === "gore"
							? 85
							: type === "aiimage"
								? 80
								: null;
		let threshold = args[2] ? parseInt(args[2], 10) : defaultThreshold;
		if (threshold !== null && !Number.isFinite(threshold)) {
			threshold = defaultThreshold;
		}
		if (type === "caps" && threshold !== null) {
			threshold = Math.min(1000, Math.max(2, threshold));
		} else if (type === "accountage" && threshold !== null) {
			threshold = Math.min(3650, Math.max(1, threshold));
		} else if ((type === "massmention" || type === "spam") && threshold !== null) {
			threshold = Math.min(100, Math.max(2, threshold));
		} else if ((type === "gore" || type === "aiimage") && threshold !== null) {
			threshold = Math.min(99, Math.max(50, threshold));
		}
		const data = { enabled: on, threshold };

		if (args[3]) {
			const requested = String(args[3])
				.split(",")
				.map((entry) => entry.trim().toLowerCase())
				.filter(Boolean);
			if (requested.length === 1 && requested[0] === "delete") {
				data.punishments = [];
				data.punishmentsOverride = true;
				data.deleteMessage = true;
				data.punishment = "delete";
			} else {
				const error = automod.validateActions(requested);
				if (error)
					return message.reply(
						buildMessage(
							error + " Valid: " + automod.MEMBER_ACTIONS.join(", "),
							0xe05252,
						),
					);
				data.punishments = automod.normalizeActions(requested);
				data.punishmentsOverride = true;
				data.punishment = data.punishments[0];
			}
		}

		const updated = await prisma.automodFilter.upsert({
			where: { configId_type: { configId: guild.id, type } },
			create: { configId: guild.id, type, ...data },
			update: data,
		});

		let suffix = "";
		if (type === "mentions") {
			try {
				await automodNative.syncMentionRule(
					prisma,
					guild,
					updated,
					cfg,
				);
			} catch (err) {
				suffix += ` Native AutoMod rule could not be updated: ${err.message}`;
			}
		}
		if (type === "keyword") {
			suffix += " Add blocked words in the dashboard.";
		}
		if (on && !cfg.enabled) {
			suffix += " Automod is still disabled. Run `automod enable on`.";
		}
		return message.reply(buildMessage("**" + type + "** filter " + (on ? "enabled" : "disabled") + "." + suffix, on ? 0x57f287 : 0xe05252));
	},
};