/**
 * Replies for the burrow economy. Amounts use the server currency. Errors say what failed.
 * Accent matches Cassie's rank-card pink (lib/rankCard.js).
 */

const ACCENT = 0xf2a7c3;

const USAGE = {
	bank: "`c.bank`, `c.bank deposit [amount|all]`, `c.bank withdraw [amount|all]`",
	pouch: "`c.pouch`, `c.pouch use <item>`, `c.pouch sell <item> [amount]`, `c.pouch gift <item> [amount] @user`",
	jobs: "`c.jobs`, `c.jobs join <job>`, `c.jobs shift [LRB pattern]`, `c.jobs perks`, `c.jobs featured`",
	repair: "`c.repair [tool]`",
	forge: "`c.forge`, `c.forge mix <recipe>`",
	quests: "`c.quests`, `c.quests claim <id>`",
	claimcode: "`c.claimcode <code>` or `c.claimcode create <code> <amount> [uses]`",
	gift: "`c.gift <amount|item> [amount] @user`",
	stall: "`c.stall`, `c.stall list <item> <qty> <price>`, `c.stall buy <id>`, `c.stall expand`",
	auction: "`c.auction`, `c.auction list <item> <qty> <start>`, `c.auction bid <id> <amount>`",
	lottery: "`c.lottery`, `c.lottery buy [count]`",
	animalrace: "`c.animalrace <pip|clover|momo|thistle> <10-500>`",
	bannerpull: "`c.bannerpull`, `c.bannerpull meadow [1-10]`",
	requiem: "`c.requiem`, `c.requiem store <item> [amount]`, `c.requiem take <item> [amount]`",
	premiumshop: "`c.premiumshop`, `c.premiumshop buy <sku>`",
	globalshop: "`c.globalshop`, `c.globalshop buy <sku>`",
	aistyle: "`c.aistyle <clover|thorn|sage|binky> [short|story|bullets]`",
	mentionbot: "`c.mentionbot on|off`, `c.mentionbot persona <words>`",
	aithread: "`c.aithread open [title]`, `c.aithread say <words>`, `c.aithread dm <words>`, `c.aithread end`",
	describeimg: "`c.describeimg` with an image attached",
	chatsum: "`c.chatsum [count]`",
	aipersona: "`c.aipersona add #channel <name> <personality>`",
	serverstash: "`c.serverstash`, `c.serverstash deposit <item> [n]`, `c.serverstash take <item> [n]`, `c.serverstash role @role`",
	shopadmin: "`c.shopadmin prefix <word>`, `give|take @user <n>`, `ban|unban @user`, `member @user`, `log`",
	privateroom: "`c.privateroom <1-24 hours> [name]`",
	econlevel: "`c.econlevel #channel` or `c.econlevel off`",
	buffnotice: "`c.buffnotice #channel [@role]` or `c.buffnotice off`",
	babel: "`c.babel`, `c.babel channel #channel`",
	econotify: "`c.econotify on|off`",
	econranks: "`c.econranks`, `c.econranks event`, `c.econranks <job>`",
	econseason: "`c.econseason`, `c.econseason enter`",
};

function clip(text) {
	const value = String(text || "");
	if (value.length <= 1800) return value;
	return `${value.slice(0, 1780)}…`;
}

function itemName(item) {
	return item?.name || "that item";
}

const DEFAULT_CURRENCY = { currencyName: "Cass Bit", currencyNamePlural: "Cass Bits", currencySymbol: "🐰" };
// Set for the duration of one synchronous render() call.
let currency = DEFAULT_CURRENCY;

function plural() {
	return currency.currencyNamePlural || currency.currencyName;
}

function coins(n) {
	const amount = Number(n) || 0;
	const label = amount === 1 ? currency.currencyName : plural();
	const symbol = currency.currencySymbol ? `${currency.currencySymbol} ` : "";
	return `${symbol}**${amount.toLocaleString()}** ${label}`;
}

function questLabel(q) {
	return q.key === "earn" ? `Earn ${coins(q.need)}` : q.label;
}

function when(ms) {
	if (!ms) return "soon";
	return `<t:${Math.floor(ms / 1000)}:R>`;
}

function failure(name, result) {
	const hint = USAGE[name] ? `\nTry ${USAGE[name]}.` : "";
	switch (result.error) {
		case "permission":
			return `That needs **Manage Server** (or a storage role, for taking from the serverstash).${hint}`;
		case "broke":
			if (result.currency === "fluff") {
				return `You need **${result.cost} fluff** for that, and you don't have enough.`;
			}
			if (result.currency === "server") {
				return `That member doesn't have ${result.cost ? coins(result.cost) : `enough ${plural()}`} in their balance.`;
			}
			return `Not enough ${plural()}${result.cost ? ` (needs ${coins(result.cost)})` : ""}. Money saved in \`c.bank\` does not count toward your balance.`;
		case "capacity":
			return `That vault is full${result.cap ? ` (room for **${result.cap.toLocaleString()}**)` : ""}. Level up to grow the bank, or clear space.`;
		case "cooldown":
			return `**${result.key || "That"}** is still on cooldown. Try again ${when(result.until)}.`;
		case "no_item":
			return `You don't have enough **${itemName(result.item)}**${result.need ? ` (need ${result.need}, have ${result.have ?? 0})` : ""}.`;
		case "no_tool":
			return `You need a ${result.toolType || result.item?.toolType || "tool"} in your pouch for that zone. Buy one with \`c.globalshop\` or mix one with \`c.forge\`.`;
		case "bad_amount":
			if (result.min != null) return `Pick an amount from ${coins(result.min)} to ${coins(result.max)}.`;
			return `That amount, code, prefix, or hour count won't work.${hint}`;
		case "bad_zone":
			return `That zone isn't on the map. Run the command with no zone to see the list.`;
		case "level":
			return `Your hop level isn't high enough yet. Need hop level **${result.need}** (you are **${result.have}**).`;
		case "not_found":
			return `Nothing matched that${result.query ? ` ("${String(result.query).slice(0, 40)}")` : ""}.${hint}`;
		case "usage":
			return `I didn't catch that.${hint}`;
		case "self":
			return `You can't do that with yourself.`;
		case "no_guild":
			return `That one only works in a server, not in DMs.`;
		case "no_job":
			return `Join a profession first: \`c.jobs join miner\` (or angler, scout, ranger, chopper, rascal).`;
		case "wrong_pattern":
			return `Wrong pattern. Enter exactly **${result.pattern}** (L left, R right, B both).`;
		case "used_code":
			if (name === "weekly") return `You already claimed this week's reward. Come back next week.`;
			if (name === "quests") return `You already claimed that quest.`;
			return `That was already claimed. One use per person.`;
		case "empty":
			return `There's nothing left to take.`;
		case "short":
			return `Not yet. Progress is **${result.have}/${result.need}**.`;
		case "low_bid":
			return `Bid higher than the current ${coins(result.bid)}.`;
		case "full":
			return `No room left${result.max ? ` (max ${result.max})` : result.slots ? ` (${result.slots} stall spots)` : ""}.`;
		case "taken":
			return `That code already exists.`;
		case "fine":
			return `**${itemName(result.item)}** is already in perfect shape.`;
		case "unsellable":
			return `**${itemName(result.item)}** can't be sold or used that way.`;
		case "use_repair":
			return `A repair kit stays in the pouch until \`c.repair\` uses it on a tool.`;
		case "have_pet":
			return `You already have **${result.pet}**. One pet at a time.`;
		case "no_credit":
			return `Your local story credits are spent for now. \`c.aicredits\` shows the pile. A few come back each new day.`;
		case "video":
			return `I can describe a picture, not a video. Attach an image instead.`;
		case "chat_thread":
			return `I couldn't open a chat thread here. Try another channel or \`c.aithread dm <words>\`.`;
		case "thread":
			return `This channel can't grow a private thread. Your ${plural()} were refunded.`;
		default:
			return `That didn't work (${result.error || "unknown"}).${hint}`;
	}
}

function eggLine() {
	return [
		"",
		"A rare note was tied to a tiny carrot in your pouch:",
		"*Thank you, Komi, for building Cassie.*",
		"```",
		"(\\_/)",
		"(•.•)",
		"(\")(\")",
		"```",
	].join("\n");
}

function success(name, result) {
	const body = renderOk(name, result);
	if (result.easterEgg) return `${body}${eggLine()}`;
	return body;
}

function renderOk(name, result) {
	if (name === "bank") {
		if (result.action === "info") {
			return `**Bank**\nBalance ${coins(result.wallet)} · saved ${coins(result.bank)} / ${result.cap.toLocaleString()}\nHop level **${result.level}** (${result.xp} XP). Capacity grows with hops. Danger can take from your balance, but the bank stays safe.`;
		}
		return `${result.action === "deposit" ? "Deposited" : "Withdrew"} ${coins(result.amount)}.\nBalance ${coins(result.wallet)} · bank ${coins(result.bank)} / ${result.cap.toLocaleString()}.`;
	}
	if (name === "death") {
		const zones = result.zones.map((z) => `• **${z.name}** (${z.kind}, ${Math.round(z.danger * 100)}% risk)`).join("\n");
		return `💀 **Risky zones**\nDeaths: **${result.deaths}**. Last loss: ${coins(result.lastDeathLoss)}.\nBalance now ${coins(result.wallet)}. Bank stays safe at ${coins(result.bank)}.\n${zones}`;
	}
	if (name === "iteminfo" && result.action === "list") {
		const lines = result.items.slice(0, 20).map((it) => `• **${it.name}** (\`${it.id}\`) — ${it.type}, sell ${it.sell ? coins(it.sell) : "—"}`).join("\n");
		return `**Item catalogue**\nThese items travel with you between servers.\n${lines}\n\`c.iteminfo <name>\` for one item.`;
	}
	if (name === "iteminfo") {
		const it = result.item;
		const extra = it.toolType ? `\nTool: ${it.toolType} tier ${it.tier}, ${it.durability} durability.` : "";
		return `**${it.name}** (\`${it.id}\`)\n${it.blurb}\nType: ${it.type}. Sell: ${it.sell ? coins(it.sell) : "not for sale"}.${extra}`;
	}
	if (name === "pouch" && result.action === "list") {
		const lines = result.rows.length ? result.rows.map((r) => `• **${r.name}** × ${r.qty}`).join("\n") : "Your pouch is empty.";
		return `👜 **Pouch**\n${lines}\nPet: ${result.pet || "none"} · look: ${result.cosmetic || "plain"}`;
	}
	if (name === "pouch" && result.action === "sell") return `Sold **${result.qty} ${result.item.name}** for ${coins(result.paid)}. Balance ${coins(result.wallet)}.`;
	if (name === "pouch" && result.action === "gift") return `🎁 Gifted **${result.qty} ${result.item.name}** to <@${result.target}>.`;
	if (name === "pouch" && result.action === "buff") return `✨ You used **${result.item.name}**. The buff holds until ${when(result.until)}.`;
	if (name === "pouch" && result.action === "hatch") return `🥚 The egg hatched and **${result.pet.name}** came out. Scratch cards like you more now.`;
	if (name === "pouch" && result.action === "wear") return `You put on **${result.item.name}**.`;
	if (name === "pouch" && result.action === "keepsake") {
		return `**${result.item.name}** stays in the pouch. The note says: thank you, Komi, for building Cassie.\n\`\`\`\n(\\_/)\n(•.•)\n(")(")\n\`\`\``;
	}
	if (name === "jobs" && result.action === "info") {
		const jobs = result.jobs.map((j) => `\`${j.id}\` ${j.name}`).join(", ");
		return `**Professions**\nYours: **${result.profession || "none"}**${result.profession ? ` (level ${result.level})` : ""}.\nFeatured today: **${result.featured}** (bonus pay).\n${jobs}\n${result.pending ? `Shift pattern waiting: **${result.pending}**` : "Start a shift with `c.jobs shift`."}`;
	}
	if (name === "jobs" && result.action === "perks") {
		return `✨ **Perks** (level ${3}+ in your job)\n${result.jobs.map((j) => `• **${j.name}** lv ${j.level}${j.active ? " — active" : ""}: ${j.perk}`).join("\n")}`;
	}
	if (name === "jobs" && result.action === "featured") return `🌟 Featured job today: **${result.job.name}**. Matching it pays extra.`;
	if (name === "jobs" && result.action === "featured-set") return `🌟 Featured job set to **${result.job.name}** for today.`;
	if (name === "jobs" && result.action === "join") return `You joined the **${result.job.name}s**. Perk "${result.job.perk}" unlocks at level 3.`;
	if (name === "jobs" && result.action === "pattern") return `**Shift minigame** for ${result.job.name}.\nEnter this pattern: **${result.pattern}**\nL = left, R = right, B = both.\n\`c.jobs shift ${result.pattern}\``;
	if (name === "jobs" && result.action === "shift") return `💪 Shift done as **${result.job.name}** (level ${result.level}). You earned ${coins(result.pay)}${result.featured ? " including the featured bonus" : ""}. Balance ${coins(result.wallet)}.`;
	if (name === "crime") {
		if (result.died) return `💀 The heist went sideways and you lost ${coins(result.lost)}. Balance ${coins(result.wallet)}. Bank is safe (${coins(result.bank)}).`;
		if (result.action === "success") return `The heist worked. ${coins(result.pay)} added to your balance${result.perk ? " (rascal perk)" : ""}. Now ${coins(result.wallet)}.`;
		return `Caught. You dropped ${coins(result.fine)}${result.perk ? " (the rascal perk softened it)" : ""}. Balance ${coins(result.wallet)}.`;
	}
	if (result.action === "list" && result.zones) {
		const lines = result.zones.map((z) => `• **${z.name}** (\`${z.id}\`) hop ${z.minLevel}${z.locked ? " — locked" : ""}${z.danger >= 0.1 ? " · dangerous" : ""}`).join("\n");
		return `🗺️ **${name} zones** (you are hop ${result.level})\n${lines}\n\`c.${name} <zone>\``;
	}
	if (result.action === "death" && result.zone) {
		return `💀 **${result.zone.name}** caught you and took ${coins(result.lost)}. Balance ${coins(result.wallet)}. Bank stays ${coins(result.bank)}.${result.broke ? ` Your **${result.tool.name}** broke.` : ""}`;
	}
	if (result.action === "gather") {
		const loot = result.loot ? `Found **${result.loot.qty} ${result.loot.name}**. ` : "";
		return `🌿 **${result.zone.name}**\n${loot}Earned ${coins(result.pay)}. Balance ${coins(result.wallet)}.${result.broke ? `\nYour **${result.tool.name}** broke. \`c.repair\` can mend the next one.` : ""}`;
	}
	if (name === "repair" && result.action === "kit") return `🧰 **${result.item.name}** is mended with a kit (${result.durability} durability).`;
	if (name === "repair") return `🧰 **${result.item.name}** is mended for ${coins(result.cost)}. Balance ${coins(result.wallet)}.`;
	if (name === "forge" && result.action === "list") {
		const lines = result.recipes.map((r) => `• \`${r.id}\` → **${r.outputName}** (${Object.entries(r.inputs).map(([id, n]) => `${n} ${id}`).join(", ")})`).join("\n");
		return `🔥 **Forge**\n${lines}\n\`c.forge mix <recipe>\``;
	}
	if (name === "forge") return `🔥 Mixed **${result.item.name}**. It's in your pouch.`;
	if (name === "buffs") {
		if (!result.buffs.length) return "✨ No buffs active.";
		return `✨ **Buffs**\n${result.buffs.map((b) => `• **${b.id}** until ${when(b.until)}`).join("\n")}`;
	}
	if (name === "cooldowns") {
		if (!result.rows.length) return "Nothing is on cooldown.";
		return `**Cooldowns**\n${result.rows.map((r) => `• **${r.key}** ${when(r.until)}`).join("\n")}`;
	}
	if (name === "quests" && result.action === "list") {
		const lines = result.board.map((q) => `• \`${q.id}\` ${questLabel(q)} — ${q.progress}/${q.need}${q.claimed ? " ✓" : ""}`).join("\n");
		return `📋 **Quests**\n${lines || "The board is empty."}\n\`c.quests claim <id>\``;
	}
	if (name === "quests") return `✅ Claimed **${questLabel(result.quest)}** for ${coins(result.pay)}. Balance ${coins(result.wallet)}.`;
	if (name === "weekly") return `🎁 Weekly reward: ${coins(result.carrots)} and **1 fluff**. Fluff pile: **${result.fluff}**. Balance ${coins(result.wallet)}.`;
	if (name === "claimcode" && result.action === "create") return `🎟️ Code **${result.code}** is live for ${coins(result.carrots)}, ${result.maxUses} use(s).`;
	if (name === "claimcode") return `🎟️ **${result.code}** dropped ${coins(result.carrots)} in your balance. Now ${coins(result.wallet)}.`;
	if (name === "gift" && result.action === "item") return `🎁 Sent **${result.qty} ${result.item.name}** to <@${result.target}>.`;
	if (name === "gift") return `🎁 Sent ${coins(result.amount)} to <@${result.target}>${result.tax ? ` (${coins(result.tax)} tax)` : ""}. Balance left: ${coins(result.wallet)}.`;
	if (name === "stall" && result.action === "search") {
		const lines = result.rows.slice(0, 10).map((r) => `• \`${r.id}\` **${r.itemId}** × ${r.quantity} — ${coins(r.price)}`).join("\n");
		return `🧺 **Player stall** (${result.used}/${result.slots} of yours)\n${lines || "No listings."}`;
	}
	if (name === "stall" && result.action === "list") return `🧺 Listed **${result.row.quantity} ${result.item.name}** for ${coins(result.row.price)} as \`${result.row.id}\`.`;
	if (name === "stall" && result.action === "buy") return `🧺 Bought **${result.item.name}** for ${coins(result.row.price)}. Balance ${coins(result.wallet)}.`;
	if (name === "stall" && result.action === "expand") return `🧺 Stall grew to **${result.slots}** spots for ${coins(result.cost)}.`;
	if (name === "auction" && result.action === "search") {
		const lines = result.rows.slice(0, 10).map((r) => `• \`${r.id}\` **${r.itemId}** × ${r.quantity} — bid ${coins(r.bid)}${r.bidderId ? " (has a bidder)" : ""}`).join("\n");
		return `🔨 **Auctions**\n${lines || "No live auctions."}`;
	}
	if (name === "auction" && result.action === "list") return `🔨 Auction \`${result.row.id}\` for **${result.item.name}** starts at ${coins(result.row.bid)} and ends ${when(result.row.endsAt)}.`;
	if (name === "auction") return `🔨 You bid ${coins(result.row.bid)} on **${result.item.name}**. Balance ${coins(result.wallet)}.`;
	if (name === "lottery" && result.action === "info") {
		return `🎟️ **Hourly lottery** (${result.hour})\nPot ${coins(result.lot.pot)}. Ticket ${coins(result.price)}. Up to 10 tickets. Draw happens when the hour turns.${result.last ? `\nLast winner: <@${result.last.winnerId}> with ${coins(result.last.pot)}.` : ""}`;
	}
	if (name === "lottery") return `🎟️ Bought **${result.qty}** ticket(s) for ${coins(result.cost)}. Pot ${coins(result.pot)}. You hold **${result.tickets}**.`;
	if (name === "animalrace" && result.action === "list") {
		return `🏁 **Animal race**\n${result.animals.map((a) => `• **${a.name}** (\`${a.id}\`) pays ${a.odds}×`).join("\n")}\nBet from ${coins(10)} to ${coins(500)}.`;
	}
	if (name === "animalrace" && result.action === "win") return `🏁 **${result.winner.name}** won and you picked them. Payout ${coins(result.payout)}. Balance ${coins(result.wallet)}.`;
	if (name === "animalrace") return `🏁 **${result.winner.name}** won. Your **${result.animal.name}** didn't place. Lost ${coins(result.amount)}. Balance ${coins(result.wallet)}.`;
	if (name === "scratchcard") return `🎫 ${result.grid.join(" ")}\n${result.prize ? `Won ${coins(result.prize)}` : "No match this time"}${result.pet ? " (your pet helped the odds)" : ""}. Balance ${coins(result.wallet)}.`;
	if (name === "bannerpull" && result.action === "list") return `🎀 **Banners** (costs fluff)\n${result.banners.map((b) => `• **${b.name}** (\`${b.id}\`) — ${b.cost} fluff`).join("\n")}\nYou have **${result.fluff}** fluff.`;
	if (name === "bannerpull") return `🎀 **${result.banner.name}**\n${result.pulls.map((p) => `• ${p.rarity}: **${p.item.name}**`).join("\n")}\nFluff left: **${result.fluff}**.`;
	if (name === "requiem" && result.action === "list") {
		const lines = result.rows.length ? result.rows.map((r) => `• **${r.name}** × ${r.qty}`).join("\n") : "The vault is empty.";
		return `🏦 **Requiem vault** ${result.used}/${result.cap}\n${lines}`;
	}
	if (name === "requiem") return `🏦 ${result.action === "store" ? "Stored" : "Took"} **${result.qty} ${result.item.name}**.`;
	if (name === "premiumshop" && result.action === "list") {
		return `✨ **Fluff shop** (premium currency)\nYou have **${result.fluff}** fluff.\n${result.items.map((s) => `• \`${s.sku}\` — ${s.price} fluff`).join("\n")}`;
	}
	if (name === "premiumshop") return `✨ Bought **${result.item.name}** for fluff. Pile left: **${result.fluff}**.`;
	if (name === "econseason" && result.action === "info") return `🌼 **${result.season.name}**\n${result.season.blurb}\nZone: **${result.zone.name}** (\`${result.zone.id}\`). \`c.econseason enter\``;
	if (name === "econranks") {
		const lines = result.rows.length ? result.rows.map((r, i) => `${i + 1}. <@${r.userId}> — ${result.mode === "worth" ? coins(r.score) : r.score.toLocaleString()}`).join("\n") : "The board is empty.";
		return `🏆 **Leaderboard** (${result.mode.replace("job:", "")})\n${lines}\nYour rank: ${result.rank || "unranked"}.`;
	}
	if (name === "econotify") return `🔔 Notices are **${result.notifications ? "on" : "off"}**. This is your personal preference.`;
	if (name === "econlevel") {
		if (result.action === "off") return "🔔 Hop level-ups will stay quiet.";
		if (result.action === "set") return `🔔 Hop level-ups will post in <#${result.channelId}>.`;
		return `🔔 Level channel: ${result.channelId ? `<#${result.channelId}>` : "not set"}.`;
	}
	if (name === "buffnotice") {
		if (result.action === "off") return "🔔 Buff notices cleared.";
		if (result.action === "set") return `🔔 Buffs announce in ${result.channelId ? `<#${result.channelId}>` : "nowhere"}${result.roleId ? ` and grant <@&${result.roleId}>` : ""}.`;
		return `🔔 Buff channel: ${result.channelId ? `<#${result.channelId}>` : "not set"}. Role: ${result.roleId ? `<@&${result.roleId}>` : "none"}.`;
	}
	if (name === "babel") {
		if (result.action === "off") return "🗼 Babel unlock notices cleared.";
		if (result.action === "set") return `🗼 Babel unlocks will post in <#${result.channelId}>. You are on floor **${result.floor}**.`;
		return `🗼 **Tower of Babel** floor **${result.floor}**. Next floor at hop level **${result.next}**.`;
	}
	if (name === "serverstash" && result.action === "list") {
		const lines = result.rows.length ? result.rows.map((r) => `• **${r.name}** × ${r.qty}`).join("\n") : "The community serverstash is empty.";
		return `📦 **Server storage**\n${lines}\nRoles who may take: ${result.roles.length ? result.roles.map((id) => `<@&${id}>`).join(", ") : "managers only"}.`;
	}
	if (name === "serverstash" && result.action === "log") {
		const lines = result.log.length ? result.log.map((r) => `• ${r.op} ${r.qty || ""} ${r.itemId || ""} <@${r.userId}>`).join("\n") : "No log entries yet.";
		return `📜 **Storage log**\n${lines}`;
	}
	if (name === "serverstash" && result.action === "role") return `📦 Storage roles updated: ${result.roles.map((id) => `<@&${id}>`).join(", ") || "managers only"}.`;
	if (name === "serverstash") return `📦 ${result.action === "deposit" ? "Added" : "Took"} **${result.qty} ${result.item.name}** ${result.action === "deposit" ? "to" : "from"} the serverstash.`;
	if (name === "shopadmin" && result.action === "info") return `🏪 **Shop extras**\nPrefix: ${result.prefix ? `\`${result.prefix}\`` : "none"}. Bans: **${result.bans}**.\nThis prefix is an extra way to call \`c.shop\`.`;
	if (name === "shopadmin" && result.action === "log") {
		const lines = result.log.length ? result.log.map((r) => `• ${r.op} <@${r.target || r.userId}>`).join("\n") : "No shop-admin log yet.";
		return `📜 **Shop log**\n${lines}`;
	}
	if (name === "shopadmin" && result.action === "prefix") return result.prefix ? `🏪 Server shop also answers to \`${result.prefix}\`.` : "🏪 Extra shop prefix cleared.";
	if (name === "shopadmin" && (result.action === "ban" || result.action === "unban")) return `🏪 <@${result.target}> is ${result.banned ? "shop-banned" : "welcome at the stall again"}.`;
	if (name === "shopadmin" && result.action === "member") return `🏪 <@${result.target}> ${result.banned ? "is shop-banned" : "can use the stall"}.${result.serverBalance != null ? `\nBalance ${coins(result.serverBalance)}.` : ""}`;
	if (name === "shopadmin") return `🏪 ${result.action === "give" ? "Gave" : "Took"} ${coins(result.amount)} ${result.action === "give" ? "to" : "from"} <@${result.target}>.`;
	if (name === "privateroom" && result.action === "list") {
		const lines = result.rows.length ? result.rows.map((r) => `• **${r.name}** until ${when(r.expiresAt)}`).join("\n") : "No open private rooms.";
		return `🧵 **Private rooms**\n${lines}`;
	}
	if (name === "privateroom" && result.action === "open") return `🧵 **${result.room.name}** is open until ${when(result.room.expiresAt)}. It cost ${coins(result.cost)}.`;
	if (name === "privateroom") return `🧵 A private room named **${result.name}** for **${result.hours}h** costs ${coins(result.cost)} and closes ${when(result.expiresAt)}.`;
	if (name === "globaleco") return `🌍 **Your burrow**\nBalance ${coins(result.wallet)} · bank ${coins(result.bank)} / ${result.cap.toLocaleString()}\nFluff **${result.fluff}** · hop **${result.level}** (${result.xp} XP)\nPet ${result.pet || "none"} · job ${result.profession || "none"}\nYour balance and bank belong to this server (\`c.balance\`). Fluff, hops, pets and items travel with you.`;
	if (name === "globalshop" && result.action === "list") {
		return `🛒 **Burrow shop**\nBalance ${coins(result.wallet)}.\n${result.items.map((s) => `• \`${s.sku}\` — ${coins(s.price)}`).join("\n")}`;
	}
	if (name === "globalshop") return `🛒 Bought **${result.name}** for ${coins(result.sku.price)}. Balance ${coins(result.wallet)}.`;
	if (name === "aistyle" && result.action === "show") {
		return `**Voice**\nPersonality: ${result.personality || "clover (default)"}. Style: ${result.replyStyle || "short"}.\nPersonalities: ${Object.keys(result.choices).join(", ")}\nStyles: ${Object.keys(result.styles).join(", ")}`;
	}
	if (name === "aistyle") return `Voice set to **${result.personality}** / **${result.replyStyle}**. Local chats will use it.`;
	if (name === "mentionbot" && result.action === "show") return `💬 Mention replies are **${result.on ? "on" : "off"}**.${result.persona ? `\nPersona: ${result.persona}` : ""}`;
	if (name === "mentionbot" && result.action === "toggle") return `💬 Mention replies are **${result.on ? "on" : "off"}**.`;
	if (name === "mentionbot") return `💬 Persona saved and mention replies are on.`;
	if (name === "aithread" && result.action === "show") return `💬 Open chats: ${result.rows.length ? result.rows.map((s) => `**${s.title}** (${s.kind})`).join(", ") : "none"}.`;
	if (name === "aithread" && result.action === "end") return "💬 Chats closed.";
	if (name === "aithread" && result.action === "open") return `💬 Opening **${result.title}**.`;
	if (name === "aithread") return result.answer || "💬 …";
	if (name === "describeimg" || name === "chatsum") return result.answer || "…";
	if (name === "aipersona" && result.action === "list") {
		const lines = result.personas.length ? result.personas.map((p) => `• **${p.name}** in <#${p.channelId}>`).join("\n") : "No channel personas yet.";
		return `**Personas**\n${lines}`;
	}
	if (name === "aipersona" && result.action === "add") return `**${result.persona.name}** will welcome members and answer when their name is said in <#${result.persona.channelId}>.`;
	if (name === "aipersona") return "Persona removed.";
	if (name === "aicredits") return `✨ Local story credits: **${result.credits}** left. Used **${result.used}** in total. Up to 40; a few refill each day. This is not a paid wallet.`;
	return `Done.`;
}

function buttonsFor(name, result) {
	if (!result.ok) return [];
	if (name === "lottery" && result.action === "info") {
		return [[{ id: "econ:lotto:buy", label: "Buy 1 ticket" }]];
	}
	if (name === "scratchcard") return [[{ id: "econ:scratch:go", label: "Scratch again" }]];
	if (name === "bannerpull" && result.action === "list") {
		return [[{ id: "econ:banner:meadow", label: "Pull Meadow" }]];
	}
	if (name === "animalrace" && result.action === "list") {
		return [result.animals.map((a) => ({ id: `econ:race:${a.id}`, label: `${a.name} 25` }))];
	}
	if (name === "quests" && result.action === "list") {
		const open = result.board.filter((q) => !q.claimed && q.progress >= q.need).slice(0, 5);
		if (!open.length) return [];
		return [open.map((q) => ({ id: `econ:quest:${q.id}`, label: `Claim ${q.id}` }))];
	}
	return [];
}

function render(name, result, serverCurrency) {
	currency = serverCurrency?.currencyName ? serverCurrency : DEFAULT_CURRENCY;
	try {
		const text = clip(result?.ok ? success(name, result) : failure(name, result || {}));
		return { text, buttons: buttonsFor(name, result || {}), accent: ACCENT };
	} finally {
		currency = DEFAULT_CURRENCY;
	}
}

function carriedText(amount, serverCurrency) {
	currency = serverCurrency?.currencyName ? serverCurrency : DEFAULT_CURRENCY;
	try {
		return `Your old cross-server savings were moved into this server as ${coins(amount)}.`;
	} finally {
		currency = DEFAULT_CURRENCY;
	}
}

function noticeText(notice) {
	if (notice.kind === "level") return `**Hop up!** <@${notice.userId}> reached hop **${notice.level}**.`;
	if (notice.kind === "babel") return `🗼 **Babel** — <@${notice.userId}> unlocked floor **${notice.floor}**.`;
	if (notice.kind === "buff") return `✨ <@${notice.userId}> used **${notice.buffName}**. Activators can wear the buff role.`;
	return "";
}

module.exports = { ACCENT, render, noticeText, failure, eggLine, carriedText };
