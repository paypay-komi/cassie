const { CATEGORY, FILE_PERMS, imageReply, say, needGuild } = require("../../lib/fun/present");
const memes = require("../../lib/fun/memes");
const { resolveImage, avatarBuffer } = require("../../lib/fun/media");

const HELP = [
	"🐰 **Meme burrow**",
	"`caption <text>` · `uncaption` · `make top | bottom`",
	"`poster title | subtitle` · `bubble <text>` · `petpet`",
	"`bonk @user` · `match @a @b` · `eject` · `stonks`",
	"`tweet [dark|dim|light] [verified] text` · `deletethis` · `mix 😀 🐰`",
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
	description: "Captions, posters, petpets, and other paw-made memes.",
	category: CATEGORY,
	usage: "{prefix}meme caption hello",
	examples: ["{prefix}meme petpet", "{prefix}meme bonk @friend", "{prefix}meme tweet light verified hop"],
	requiredBotPermissions: FILE_PERMS,
	async execute(message, args) {
		const sub = String(args[0] || "").toLowerCase();
		const rest = args.slice(1);
		if (!sub || sub === "help") return message.reply(say(HELP));

		if (sub === "bonk") {
			const guildError = needGuild(message);
			if (guildError) return message.reply(say(guildError));
			const target = message.mentions?.users?.first?.();
			if (!target) return message.reply(say("Mention the bunny to bonk. `c.meme bonk @friend`. The action gif is still `c.bonk`."));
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
			if (users.length < 2) return message.reply(say("Mention 2 to 4 bunnies. `c.meme match @a @b`."));
			const buffers = [];
			for (const user of users) buffers.push(await avatarBuffer(user));
			const matched = await memes.matchAvatars(buffers);
			if (matched.error) return message.reply(say(matched.message));
			return message.reply(imageReply({
				title: "burrow match",
				description: users.map((user) => user.username).join(" · "),
				file: matched.buffer,
				filename: "match.png",
			}));
		}

		if (sub === "mix") {
			const pair = memes.parseEmojiPair(rest.join(" "));
			if (!pair) return message.reply(say("Give me two emoji. `c.meme mix 😀 🐰` or two custom emoji."));
			try {
				const { fetchImageBuffer } = require("../../lib/remoteImage");
				const left = await fetchImageBuffer(pair[0].url);
				const right = await fetchImageBuffer(pair[1].url);
				const mixed = await memes.mixBuffers(left, right);
				return message.reply(imageReply({
					title: "emoji mix",
					description: "Two sprites, blended in the burrow.",
					file: mixed,
					filename: "mix.png",
				}));
			} catch (err) {
				return message.reply(say(`🥕 I couldn't fetch those emoji sprites. ${err.message || ""}`.trim()));
			}
		}

		if (sub === "tweet") {
			const parsed = memes.parseTweet(rest);
			if (!parsed.text) return message.reply(say("Add some words. `c.meme tweet dark verified carrots are up`."));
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
				description: parsed.verified ? "Verified paw-check on." : "A made-up burrow post.",
				file,
				filename: "tweet.png",
			}));
		}

		const source = await picture(message);
		if (source?.error) return message.reply(say(`🥕 ${source.error}`));
		if (!source) return message.reply(say("Attach a picture, reply to one, or mention someone."));

		let file;
		let filename = `${sub}.png`;
		let description = "Paw-made.";
		if (sub === "caption") {
			if (!rest.length) return message.reply(say("Add the caption. `c.meme caption hello burrow`."));
			file = await memes.addCaption(source, rest.join(" "));
			description = rest.join(" ");
		} else if (sub === "uncaption") {
			const cropped = await memes.removeCaption(source);
			if (cropped.error) return message.reply(say(`🥕 ${cropped.message}`));
			file = cropped.buffer;
			description = cropped.message;
		} else if (sub === "make") {
			const parts = memes.splitCaption(rest);
			if (!parts.top) return message.reply(say("Add top and bottom text. `c.meme make top text | bottom text`."));
			file = await memes.meme(source, parts.top, parts.bottom);
			description = `${parts.top} / ${parts.bottom || "…"}`;
		} else if (sub === "poster") {
			const parts = memes.splitCaption(rest);
			if (!parts.top) return message.reply(say("Add a title. `c.meme poster keep hopping | you are doing fine`."));
			file = await memes.poster(source, parts.top, parts.bottom);
			description = parts.top;
		} else if (sub === "bubble") {
			if (!rest.length) return message.reply(say("Add the words in the bubble. `c.meme bubble hop hop`."));
			file = await memes.speechBubble(source, rest.join(" "));
		} else if (sub === "petpet") {
			file = await memes.petpet(source);
			filename = "petpet.gif";
			description = "Pat pat.";
		} else if (sub === "eject" || sub === "sus") {
			file = await memes.ejectGif(source);
			filename = "eject.gif";
			description = "Ejected from the burrow. Original bunny, not a copied crewmate.";
		} else if (sub === "stonks") {
			file = await memes.stonks(source);
			description = "The carrot chart only goes up.";
		} else if (sub === "deletethis") {
			file = await memes.deleteThis(source);
			description = "delete this";
		} else {
			return message.reply(say(HELP));
		}
		return message.reply(imageReply({ title: sub, description, file, filename }));
	},
};
