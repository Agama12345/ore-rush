import { Client, EmbedBuilder, Events, GatewayIntentBits } from "discord.js";

const token = process.env.DISCORD_BOT_TOKEN;
if (!token) {
  console.error("Set DISCORD_BOT_TOKEN before starting the Ore Rush Discord bot.");
  process.exit(1);
}

const releaseUrl = "https://github.com/Agama12345/ore-rush/releases/latest";
const gameUrl = process.env.ORE_RUSH_GAME_URL || releaseUrl;
const coverUrl =
  process.env.ORE_RUSH_IMAGE_URL ||
  "https://raw.githubusercontent.com/Agama12345/ore-rush/main/desktop/build/icon.png";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

function createGameCard() {
  return new EmbedBuilder()
    .setColor(0x86d05a)
    .setTitle("Ore Rush")
    .setURL(gameUrl)
    .setDescription(
      "Trójwymiarowa gra voxelowa od Agama12345. Kop rudy, odkrywaj jaskinie i biomy, twórz przedmioty oraz buduj we własnym świecie."
    )
    .setThumbnail(coverUrl)
    .addFields(
      {
        name: "Tryby gry",
        value: "Survival · Zimowy survival · Sprint · Creative · Multiplayer",
      },
      {
        name: "Platformy",
        value: "Przeglądarka · Windows",
        inline: true,
      },
      {
        name: "Wydania",
        value: `[Zobacz i pobierz Ore Rush](${releaseUrl})`,
        inline: true,
      }
    )
    .setFooter({ text: "Ore Rush · Agama12345" });
}

function normalizeQuery(value) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Ore Rush game-card bot connected as ${readyClient.user.tag}`);
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild || !client.user) return;
  if (!message.mentions.users.has(client.user.id)) return;

  const query = message.content
    .replace(new RegExp(`<@!?${client.user.id}>`, "g"), "")
    .trim();
  if (!query) {
    await message.reply({
      content: "Użyj: @game Ore Rush",
      allowedMentions: { repliedUser: false },
    });
    return;
  }

  if (normalizeQuery(query) !== "orerush") return;

  await message.reply({
    embeds: [createGameCard()],
    allowedMentions: { repliedUser: false },
  });
});

client.login(token).catch((error) => {
  console.error("Could not connect the Ore Rush Discord bot:", error.message);
  process.exitCode = 1;
});
