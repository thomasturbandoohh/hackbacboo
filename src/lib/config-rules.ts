// Field rules for the bot configuration, shared by the form (instant warnings) and the server
// (final gate before testing or going online). Returns a message per wrong field, null when fine.

export type SettingsInput = {
  telegram_token: string;
  chat_id: string;
  lynx_endpoint: string;
  lynx_api_key: string;
};

export type FieldName = "telegram_token" | "chat_id" | "lynx_endpoint";

/**
 * Cleans what people really paste as a Chat ID: stray spaces, quotes, invisible characters, a long
 * dash instead of "-", or the public link of the channel (t.me/name becomes @name).
 */
export function normalizeChatId(raw: string): string {
  const clean = raw
    .replace(/[\s\u200B-\u200D\u2060\uFEFF"'`“”‘’]/g, "")
    .replace(/^[\u2010-\u2015\u2212]/, "-");
  const link = /^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me)\/([A-Za-z]\w{3,})\/?$/.exec(clean);
  return link ? `@${link[1]}` : clean;
}

function chatIdProblem(raw: string): string | null {
  const chat = normalizeChatId(raw);
  if (!chat) return "Informe o Chat ID do canal ou grupo";
  if (/^-?\d{5,}$/.test(chat) || /^@[A-Za-z]\w{3,}$/.test(chat)) return null;
  if (/(t\.me|telegram\.me)\/(\+|joinchat)/.test(chat)) return "Link de convite não serve aqui. Use o número do canal (ex.: -1001234567890) ou @nomedocanal";
  return "Chat ID errado. Canal começa com -100 (ex.: -1001234567890) ou use @nomedocanal";
}

function httpsProblem(raw: string): string | null {
  if (/\s/.test(raw)) return "O endereço não pode ter espaços";
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "Endereço inválido. Comece com https://";
  }
  if (url.protocol !== "https:") return "Use um endereço que comece com https://";
  if (!url.hostname.includes(".")) return "Endereço incompleto";
  return null;
}

export function checkSettings(s: SettingsInput): Record<FieldName, string | null> {
  const token = s.telegram_token.trim();
  const endpoint = s.lynx_endpoint.trim();
  return {
    telegram_token: !token ? "Cole o token gerado pelo @BotFather" : /^\d{6,}:[\w-]{30,}$/.test(token) ? null : "Formato errado. O token é assim: 123456789:AAH...",
    chat_id: chatIdProblem(s.chat_id),
    lynx_endpoint: !endpoint ? "Informe o endereço da API da Lynxmetrics" : httpsProblem(endpoint),
  };
}

export const settingsComplete = (s: SettingsInput) => Object.values(checkSettings(s)).every((v) => v === null);
