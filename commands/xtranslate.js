'use strict';

const {
  SlashCommandBuilder, PermissionFlagsBits, InteractionContextType, MessageFlags,
} = require('discord.js');
const urlSettings = require('../core/url-settings');
const { TWITTER_PROVIDERS, normalizeTwitterLanguage, twitterLanguageSuffix } = require('../utils/twitter');

const languages = [
  { name: '繁體中文', value: 'zh-hant' },
  { name: '簡體中文', value: 'zh-hans' },
  { name: '英文', value: 'en' },
  { name: '日文', value: 'ja' },
  { name: '韓文', value: 'ko' },
  { name: '關閉翻譯', value: 'off' },
];

// Bot 擁有者可代替伺服器管理員設定；未設定 BOT_OWNER_ID 時不放行任何人。
function canManage(interaction) {
  const permissions = interaction.memberPermissions || interaction.member?.permissions;
  if (permissions?.has?.(PermissionFlagsBits.ManageGuild)) return true;
  const ownerId = process.env.BOT_OWNER_ID;
  return Boolean(ownerId) && interaction.user?.id === ownerId;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('xtranslate')
    .setDescription('設定此伺服器 X 貼文使用的翻譯語言與預覽服務')
    .setContexts(InteractionContextType.Guild)
    // 先用 Discord 的預設權限控制顯示，再於 execute 內做執行期檢查。
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(sub => sub.setName('set').setDescription('更改此伺服器的翻譯語言或預覽服務')
      .addStringOption(option => option.setName('language')
        .setDescription('選擇或輸入語言代碼，例如 zh-TW、en、ja。輸入 off 可關閉翻譯')
        .setMaxLength(20).setAutocomplete(true))
      .addStringOption(option => option.setName('provider').setDescription('X 連結轉換使用的服務')
        .addChoices(...TWITTER_PROVIDERS.map(host => ({ name: host, value: host })))))
    .addSubcommand(sub => sub.setName('status').setDescription('查看此伺服器的 X 貼文預覽設定'))
    .addSubcommand(sub => sub.setName('reset').setDescription('清除此伺服器的設定，恢復使用 Bot 預設值')),

  async autocomplete(interaction) {
    const query = interaction.options.getFocused().trim().toLowerCase();
    const code = normalizeTwitterLanguage(query);
    const choices = languages.filter(({ name, value }) =>
      name.includes(query) || value.includes(query) || value === code);
    if (code && !choices.some(choice => choice.value === code)) choices.push({ name: code, value: code });
    return interaction.respond(choices);
  },

  async execute(interaction) {
    const reply = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
    const guildId = interaction.guildId || interaction.guild?.id;
    if (!guildId) return reply('❗ 這個指令只能在伺服器中使用。');
    if (!canManage(interaction)) return reply('❌ 你需要「管理伺服器」權限才能使用這個指令。');

    const sub = interaction.options.getSubcommand();
    if (sub === 'set') {
      const input = interaction.options.getString('language');
      const provider = interaction.options.getString('provider');
      if (input === null && provider === null) return reply('請選擇翻譯語言或預覽服務。');
      const language = normalizeTwitterLanguage(input);
      if (input !== null && !language) return reply('請輸入語言代碼，例如 zh-TW、en、ja，或使用 off 關閉翻譯。');
      if (provider !== null && !TWITTER_PROVIDERS.includes(provider)) return reply('請從清單選擇預覽服務。');
      urlSettings.setTwitterSettings(guildId, provider, language);
    } else if (sub === 'reset') {
      urlSettings.resetTwitterSettings(guildId);
    }

    const { targetHost, language } = urlSettings.getTwitterSettings(guildId);
    const suffix = twitterLanguageSuffix(language, targetHost);
    const label = languages.find(choice => choice.value === language)?.name ?? language;
    const translation = suffix ? `翻譯成 ${label}（\`/${suffix}\`）` : '顯示原文';
    const converting = urlSettings.getMaster(guildId).enabled && urlSettings.getTarget(guildId, 'twitter').enabled;
    const note = converting ? '' : '\n此伺服器目前已關閉 X 網址轉換，設定會在重新開啟後生效；可用 `/url status` 查看。';
    return reply(`${sub === 'reset' ? '已恢復預設。' : ''}此伺服器的 X 貼文會使用 \`${targetHost}\`，${translation}。${note}`);
  },
};
