// Field rules for the bot configuration, shared by the form (instant warnings) and the server
// (final gate before testing or going online). Returns a message per wrong field, null when fine.

export type SettingsInput = {
  telegram_token: string;
  chat_id: string;
  lynx_endpoint: string;
  lynx_api_key: string;
  elephabet_link: string;
  sticker_mode: string;
  sticker_file_id: string;
};

export type FieldName = "telegram_token" | "chat_id" | "lynx_endpoint" | "elephabet_link" | "sticker_file_id";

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
  const chat = s.chat_id.trim();
  const endpoint = s.lynx_endpoint.trim();
  const link = s.elephabet_link.trim();
  const sticker = s.sticker_file_id.trim();
  return {
    telegram_token: !token ? "Cole o token gerado pelo @BotFather" : /^\d{6,}:[\w-]{30,}$/.test(token) ? null : "Formato errado. O token é assim: 123456789:AAH...",
    chat_id: !chat
      ? "Informe o Chat ID do canal ou grupo"
      : /^-100\d{6,}$/.test(chat) || /^-\d{6,}$/.test(chat) || /^@[A-Za-z]\w{3,}$/.test(chat)
        ? null
        : "Chat ID errado. Canal começa com -100 (ex.: -1001234567890) ou use @nomedocanal",
    lynx_endpoint: !endpoint ? "Informe o endereço da API da Lynxmetrics" : httpsProblem(endpoint),
    elephabet_link: !link ? "Informe o link da Elephabet" : httpsProblem(link),
    sticker_file_id:
      s.sticker_mode !== "custom" ? null : !sticker ? "Cole o File ID do sticker" : /^[\w-]{20,}$/.test(sticker) ? null : "File ID errado. Ele é um código longo, ex.: CAACAgIAAxkB...",
  };
}

export const settingsComplete = (s: SettingsInput) => Object.values(checkSettings(s)).every((v) => v === null);
