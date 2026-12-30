"use strict";

const { ApplicationCommandType, Routes } = require("discord.js");

/**
 * Replace the app's global commands. Discord rejects a bulk overwrite that
 * drops the Activity entry point command (error 50240), so keep that one.
 */
async function overwriteCommands(rest, clientId, commands) {
	const route = Routes.applicationCommands(clientId);
	const existing = await rest.get(route);
	const entryPoint = (existing || []).find((cmd) => cmd.type === ApplicationCommandType.PrimaryEntryPoint);
	const body = entryPoint ? [...commands, entryPoint] : commands;
	await rest.put(route, { body });
	return { entryPoint: entryPoint || null };
}

module.exports = { overwriteCommands };
