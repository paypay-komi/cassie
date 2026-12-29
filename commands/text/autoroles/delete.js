const { PermissionsBitField } = require("discord.js");

const { getLogger } = require("../../../lib/logger.js");

const log = getLogger("autoroles:delete");

const prisma = require("../../../db/index.js").prisma;

module.exports = {

commandId: "00446761-1be1-438d-8b9f-b779f01ea701",
    name: "delete",
    description: "deletes an auto role",

    requiredBotPermissions: [
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ReadMessageHistory,
        PermissionsBitField.Flags.ManageRoles,
    ],

    requiredUserPermissions: [PermissionsBitField.Flags.ManageRoles],

    parent: "autorole",
    aliases: ["remove", "rm"],

    // Text commands receive (message, args), so accept a mention, id or name.
    async execute(message, args) {
        const input = args.join(" ").trim();
        if (!input) {
            return message.reply("Please mention the auto role to delete.");
        }

        const id = input.match(/^<@&(\d+)>$/)?.[1] || input;
        const role =
            message.guild.roles.cache.get(id) ||
            message.guild.roles.cache.find((r) => r.name.toLowerCase() === input.toLowerCase());
        if (!role) {
            return message.reply(`I couldn't find a role called \`${input}\`.`);
        }

        try {
            const { count } = await prisma.guildMemberRoleRequirement.deleteMany({
                where: { guildId: message.guild.id, roleId: role.id },
            });
            if (!count) {
                return message.reply({
                    content: `${role} isn't configured as an auto role.`,
                    allowedMentions: { parse: [] },
                });
            }
        } catch (error) {
            log.error(`Failed to delete autorole ${role.id} in guild ${message.guild.id}:`, error);
            return message.reply("Something went wrong while deleting that auto role.");
        }

        return message.reply({
            content: `Auto role ${role} deleted successfully!`,
            allowedMentions: { parse: [] },
        });
    },
};
