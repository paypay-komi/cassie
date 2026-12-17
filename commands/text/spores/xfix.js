const { PermissionsBitField } = require("discord.js");
const { getCtx } = require("../../../lib/spores");
const { buildMessage } = require("../../../lib/v2Reply");

module.exports = {
	commandId: "20ea2415-3d9b-472b-a67b-4b7615331e91",
	name: "xfix",
	description: "Toggle the x-link fixer in this channel (or list the channels)",
	parent: "spores",
	aliases: ["xlink"],
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages],
	requiredUserPermissions: [PermissionsBitField.Flags.ManageChannels],

	async execute(message, args) {
		const { store, config } = getCtx();
		const sub = args[0]?.toLowerCase();

		if (sub === "list") {
			const ids = [
				...new Set([
					...config.xfix.channels,
					...(await store.getXfixChannels(message.guild.id)),
				]),
			];
			return message.reply(
				buildMessage(
					ids.length
						? `x-fix is on in: ${ids.map((id) => `<#${id}>`).join(", ")}`
						: "x-fix isn't on in any channel yet. Run `c.spores xfix` in a media channel.",
					0x5865f2,
				),
			);
		}

		const target = args[0]
			? message.guild.channels.cache.get(args[0].replace(/[<#>]/g, ""))
			: message.channel;
		if (!target || !target.isTextBased()) {
			return message.reply(buildMessage("that's not a valid text channel", 0xed4245));
		}
		if (config.xfix.channels.includes(target.id)) {
			return message.reply(
				buildMessage("x-fix is pinned on there by config.json, change it there", 0xfaa61a),
			);
		}

		const on = await store.toggleXfixChannel(message.guild.id, target.id);
		const warn =
			on && !target.permissionsFor(message.guild.members.me)?.has(PermissionsBitField.Flags.ManageMessages)
				? "\n-# i don't have Manage Messages there, so i'll reply with the fixed link instead of deleting the original"
				: "";
		return message.reply(
			buildMessage(`x-fix is now **${on ? "ON" : "OFF"}** in <#${target.id}>${warn}`, on ? 0x28a745 : 0xfaa61a),
		);
	},
};
