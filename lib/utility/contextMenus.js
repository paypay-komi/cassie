"use strict";

const { ContextMenuCommandBuilder, ApplicationCommandType } = require("discord.js");

const USER_MENUS = ["Bunny avatar", "Bunny banner", "Bunny profile"];
const MESSAGE_MENUS = ["Hop translate", "Burrow remind", "Paw edit", "Hop media"];

function contextMenuJson() {
	const user = (name) => new ContextMenuCommandBuilder().setName(name).setType(ApplicationCommandType.User).toJSON();
	const message = (name) => new ContextMenuCommandBuilder().setName(name).setType(ApplicationCommandType.Message).toJSON();
	return [...USER_MENUS.map(user), ...MESSAGE_MENUS.map(message)];
}

module.exports = { USER_MENUS, MESSAGE_MENUS, contextMenuJson };
