// AI-assisted: admin setup/status helper for the verification & alt-guard
// system, plus a way to (re)post the persistent verification panel.
const { PermissionsBitField } = require("discord.js");
const altGuard = require("../../lib/altGuard");
const { syncPanel } = require("../../lib/verifyPanel");
const { buildMessage } = require("../../lib/v2Reply");

const HELP = [
	"## 🔒 Verification setup",
	"**1.** In the dashboard (Verification tab), pick a panel channel, a verified role, and an optional unverified role.",
	"**2.** Turn on **Enable member verification** (and the master switch).",
	"**3.** Click **Post / update panel** (or run `altguard panel`). Members click it and get a personal link.",
	"**4.** Optional: enable join DMs and/or the unverified role so new members are guided to verify.",
	"**5.** Optional: enable **Alt detection** (review-only by default) and **VPN / proxy detection**.",
	"**6.** Review flags under **Manual review**. Data auto-expires after the retention window; members can self-delete from the page.",
	"",
	"`altguard status` — current configuration · `altguard panel` — post/update the panel",
].join("\n");

function yes(v) {
	return v ? "✅" : "❌";
}

module.exports = {
	commandId: "acb6495b-5c78-4e1d-8e1a-93289fad835e",
	name: "altguard",
	description: "Set up and check the verification & alt-guard system.",
	usage: "altguard [status|panel]",
	aliases: ["verification-setup", "ag"],
	dmUse: false,
	category: {
		name: "Moderation",
		emoji: "🔒",
		description: "Punish, jail, and keep the server clean.",
		order: 37,
	},
	requiredUserPermissions: [PermissionsBitField.Flags.ManageGuild],
	requiredBotPermissions: [
		PermissionsBitField.Flags.SendMessages,
		PermissionsBitField.Flags.ReadMessageHistory,
	],

	async execute(message, args) {
		const prisma = message.client.db.prisma;
		const guild = message.guild;
		const sub = (args[0] || "").toLowerCase();

		if (sub === "help") {
			return message.reply(buildMessage(HELP, 0x5865f2));
		}

		const cfg = await altGuard.ensureConfig(prisma, guild.id);

		if (sub === "panel") {
			if (!cfg.verifyChannelId) {
				return message.reply(
					buildMessage(
						"Set a panel channel first (dashboard → Verification → Panel channel).",
						0xe05252,
					),
				);
			}
			const result = await syncPanel(message.client, guild.id, cfg);
			if (!result.ok) {
				return message.reply(buildMessage(`Couldn't post the panel: ${result.error}`, 0xe05252));
			}
			altGuard.invalidateGuild(guild.id);
			return message.reply(
				buildMessage(`Verification panel posted in <#${cfg.verifyChannelId}>.`, 0x57f287),
			);
		}

		const [exemptions, pending] = await Promise.all([
			prisma.altGuardExemption.count({ where: { guildId: guild.id } }),
			prisma.altFlag.count({ where: { guildId: guild.id, status: "pending" } }),
		]);

		const lines = [
			"## 🔒 Verification status",
			`Master switch: ${yes(cfg.enabled)} · Member verification: ${yes(cfg.verificationEnabled)}`,
			`Verified role: ${cfg.verifyRoleId ? `<@&${cfg.verifyRoleId}>` : "—"} · Unverified role: ${cfg.unverifiedRoleId ? `<@&${cfg.unverifiedRoleId}>` : "—"}`,
			`Panel channel: ${cfg.verifyChannelId ? `<#${cfg.verifyChannelId}>` : "—"} · Panel posted: ${yes(cfg.verifyPanelMessageId)}`,
			`Join DMs: ${yes(cfg.verifyDmEnabled)} · Required to keep access: ${yes(cfg.verificationRequired)}`,
			`Alt detection: ${yes(cfg.altDetectionEnabled)} (${cfg.altSensitivity}) · VPN detection: ${yes(cfg.vpnDetectionEnabled)} (${cfg.ipProvider}, ${cfg.vpnEnforcementMode})`,
			`Exemptions: ${exemptions} · Pending flags: ${pending} · Retention: ${cfg.retentionDays} days`,
			"",
			"Run `altguard help` for the setup steps, or `altguard panel` to post the panel.",
		];

		return message.reply(buildMessage(lines.join("\n"), 0x5865f2));
	},
};
