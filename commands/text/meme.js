const { PermissionsBitField, AttachmentBuilder } = require("discord.js");
const { buildMessage } = require("../../lib/v2Reply");
const { embed } = require("../../lib/games/gameKit");
const memes = require("../../lib/fun/memes");
const { resolveImage, avatarBuffer } = require("../../lib/fun/media");

const ACCENT = 0xff8c42;
const CATEGORY = {
	name: "Fun",
	emoji: "🎉",
	description: "Fun commands, actions, and entertainment.",
	order: 40,
};
const PERMS = [
	PermissionsBitField.Flags.SendMessages,
	PermissionsBitField.Flags.ReadMessageHistory,
	PermissionsBitField.Flags.EmbedLinks,
];
const FILE_PERMS = [
	...PERMS,
	PermissionsBitField.Flags.AttachFiles,
];

function needGuild(message) {
	if (!message.guildId) return "This command only works in a server, not in DMs.";
	return null;
}

function imageReply({ title, description, file, filename }) {
	const card = embed(String(title), description, ACCENT);
	card.setFooter({ text: "Cassie" });
	const attachment = new AttachmentBuilder(file, { name: filename });
	card.setImage(`attachment://${filename}`);
	return {
		embeds: [card],
		files: [attachment],
		allowedMentions: { parse: [] },
	};
}

const HELP = [
	"**Meme tools**",
	"`caption <text>` · `uncaption` · `make top | bottom`",
	"`poster title | subtitle` · `bubble <text>` · `petpet`",
	"`bonk @user` · `match @a @b` · `eject` · `stonks`",
	"`tweet [dark|dim|light] [verified] text` · `deletethis` · `mix 😀 🐱`",
].join("\n");

async function picture(message) {
	try {
		return await resolveImage(message);
	} catch (err) {
		return { error: err.message || "I couldn't fetch that picture." };
	}
}

module.exports = {
	commandId: "49c6e19c-3fcf-4b17-9143-e3fb9ac4232b",
	name: "meme",
	aliases: ["funmeme"],
	slash: false,
	description: "Captions, posters, petpets, and other memes.",
	category: CATEGORY,
	usage: "{prefix}meme caption hello",
	examples: ["{prefix}meme petpet", "{prefix}meme bonk @friend", "{prefix}meme tweet light verified hop"],
	requiredBotPermissions: FILE_PERMS,
	async execute(message, args) {
		const sub = String(args[0] || "").toLowerCase();
		const rest = args.slice(1);
		if (!sub || sub === "help") return message.reply(buildMessage(HELP, ACCENT));

		if (sub === "bonk") {
			const guildError = needGuild(message);
			if (guildError) return message.reply(buildMessage(guildError, ACCENT));
			const target = message.mentions?.users?.first?.();
			if (!target) return message.reply(buildMessage("Mention the user to bonk. `c.meme bonk @friend`. The action gif is still `c.bonk`.", ACCENT));
			const prisma = message.client?.db?.prisma;
			let count = 1;
			if (prisma) {
				const row = await prisma.funBonk.upsert({
					where: { guildId_userId: { guildId: message.guildId, userId: target.id } },
					create: { guildId: message.guildId, userId: target.id, count: 1 },
					update: { count: { increment: 1 } },
				});
				count = row.count;
			}
			const file = await memes.bonkCard(await avatarBuffer(target), count);
			return message.reply(imageReply({
				title: "bonk",
				description: `**${target.username}** has been bonked **${count}** time${count === 1 ? "" : "s"}.`,
				file,
				filename: "bonk.png",
			}));
		}

		if (sub === "match") {
			const users = [...(message.mentions?.users?.values?.() || [])].slice(0, 4);
			if (users.length < 2) return message.reply(buildMessage("Mention 2 to 4 people. `c.meme match @a @b`.", ACCENT));
			const buffers = [];
			for (const user of users) buffers.push(await avatarBuffer(user));
			const matched = await memes.matchAvatars(buffers);
			if (matched.error) return message.reply(buildMessage(matched.message, ACCENT));
			return message.reply(imageReply({
				title: "match",
				description: users.map((user) => user.username).join(" · "),
				file: matched.buffer,
				filename: "match.png",
			}));
		}

		if (sub === "mix") {
			const pair = memes.parseEmojiPair(rest.join(" "));
			if (!pair) return message.reply(buildMessage("Give me two emoji. `c.meme mix 😀 🐱` or two custom emoji.", ACCENT));
			try {
				const { fetchImageBuffer } = require("../../lib/remoteImage");
				const left = await fetchImageBuffer(pair[0].url);
				const right = await fetchImageBuffer(pair[1].url);
				const mixed = await memes.mixBuffers(left, right);
				return message.reply(imageReply({
					title: "emoji mix",
					description: "Two sprites, blended.",
					file: mixed,
					filename: "mix.png",
				}));
			} catch (err) {
				return message.reply(buildMessage(`I couldn't fetch those emoji sprites. ${err.message || ""}`.trim(), ACCENT));
			}
		}

		if (sub === "tweet") {
			const parsed = memes.parseTweet(rest);
			if (!parsed.text) return message.reply(buildMessage("Add some words. `c.meme tweet dark verified hello world`.", ACCENT));
			const user = message.mentions?.users?.first?.() || message.author;
			let avatar = null;
			try { avatar = await avatarBuffer(user); } catch { avatar = null; }
			const file = await memes.fakeTweet({
				name: user.username,
				handle: user.username,
				text: parsed.text.replace(/<@!?\d+>/g, "").trim(),
				theme: parsed.theme,
				verified: parsed.verified,
				avatar,
			});
			return message.reply(imageReply({
				title: `tweet · ${parsed.theme}`,
				description: parsed.verified ? "Verified check on." : "A made-up post.",
				file,
				filename: "tweet.png",
			}));
		}

		const source = await picture(message);
		if (source?.error) return message.reply(buildMessage(source.error, ACCENT));
		if (!source) return message.reply(buildMessage("Attach a picture, reply to one, or mention someone.", ACCENT));

		let file;
		let filename = `${sub}.png`;
		let description = "Done.";
		if (sub === "caption") {
			if (!rest.length) return message.reply(buildMessage("Add the caption. `c.meme caption hello`.", ACCENT));
			file = await memes.addCaption(source, rest.join(" "));
			description = rest.join(" ");
		} else if (sub === "uncaption") {
			const cropped = await memes.removeCaption(source);
			if (cropped.error) return message.reply(buildMessage(cropped.message, ACCENT));
			file = cropped.buffer;
			description = cropped.message;
		} else if (sub === "make") {
			const parts = memes.splitCaption(rest);
			if (!parts.top) return message.reply(buildMessage("Add top and bottom text. `c.meme make top text | bottom text`.", ACCENT));
			file = await memes.meme(source, parts.top, parts.bottom);
			description = `${parts.top} / ${parts.bottom || "…"}`;
		} else if (sub === "poster") {
			const parts = memes.splitCaption(rest);
			if (!parts.top) return message.reply(buildMessage("Add a title. `c.meme poster keep going | you are doing fine`.", ACCENT));
			file = await memes.poster(source, parts.top, parts.bottom);
			description = parts.top;
		} else if (sub === "bubble") {
			if (!rest.length) return message.reply(buildMessage("Add the words in the bubble. `c.meme bubble hello`.", ACCENT));
			file = await memes.speechBubble(source, rest.join(" "));
		} else if (sub === "petpet") {
			file = await memes.petpet(source);
			filename = "petpet.gif";
			description = "Pat pat.";
		} else if (sub === "eject" || sub === "sus") {
			file = await memes.ejectGif(source);
			filename = "eject.gif";
			description = "Ejected. Not a copied crewmate.";
		} else if (sub === "stonks") {
			file = await memes.stonks(source);
			description = "The chart only goes up.";
		} else if (sub === "deletethis") {
			file = await memes.deleteThis(source);
			description = "delete this";
		} else {
			return message.reply(buildMessage(HELP, ACCENT));
		}
		return message.reply(imageReply({ title: sub, description, file, filename }));
	},
};
