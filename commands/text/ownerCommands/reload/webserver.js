const { PermissionsBitField } = require("discord.js");
const path = require("path");

module.exports = {

commandId: "744a5d6e-b306-4028-b4c5-1f53ebff8e25",
	name: "webserver",
	description: "Hot-reloads the web server (landing page, routes, 404) without restarting the bot.",
	requiredBotPermissions: [PermissionsBitField.Flags.SendMessages],
	parent: "reload",

	async execute(message) {
		const msg = await message.reply("♻️ Reloading web server...");

		const tasksPath = path.resolve(
			"startuptasks",
			"infrastructure",
			"startWebServer.js",
		);
		const routesDir = path.resolve("routes");

		const results = await message.client.shard.broadcastEval(async (client, {
			tasksPath,
			routesDir,
		}) => {
			if (client.shard && client.shard.ids[0] !== 0) {
				return { shard: client.shard.ids[0], ok: true, skipped: true };
			}

			const path = require("path");
			const fs = require("fs");

			function walk(dir) {
				const entries = fs.readdirSync(dir);
				let out = [];
				for (const entry of entries) {
					const full = path.join(dir, entry);
					if (fs.statSync(full).isDirectory()) {
						out = out.concat(walk(full));
					} else if (entry.endsWith(".js")) {
						out.push(full);
					}
				}
				return out;
			}

			// 1. Cleanup the running web server before starting a fresh listener.
			const oldTask = require.cache[require.resolve(tasksPath)];
			const oldExports = oldTask?.exports || client.__cassieWebServer;
			if (oldExports && typeof oldExports.cleanup === "function") {
				await oldExports.cleanup(client);
			}

			// 2. Clear ALL route module caches recursively
			for (const filePath of walk(routesDir)) {
				delete require.cache[require.resolve(filePath)];
			}

			// 3. Reload the web server startup task (fresh module = fresh app)
			delete require.cache[require.resolve(tasksPath)];
			const task = require(tasksPath);

			if (typeof task.execute === "function") {
				await task.execute(client);
				return { shard: client.shard?.ids[0] ?? 0, ok: true };
			}

			return { shard: client.shard?.ids[0] ?? 0, ok: false };
		}, {
			context: { tasksPath, routesDir },
		});

		const success = results.every(r => r.ok);
		await msg.edit({
			content: success
				? `✅ Web server reloaded across ${results.length} shard(s). Uptime preserved.`
				: `⚠️ Web server reload completed with errors on some shards.`,
		});
	},
};
