import { describe, expect, it } from "vitest";

import { checkSettings, normalizeChatId, settingsComplete, type SettingsInput } from "@/lib/config-rules";

const good: SettingsInput = {
  telegram_token: "123456789:AAHabcdefghijklmnopqrstuvwxyz012345",
  chat_id: "-1001234567890",
  lynx_endpoint: "https://api.lynxmetrics.example/bacbo",
  lynx_api_key: "",
};

describe("configuration rules", () => {
  it("accepts a fully correct configuration", () => {
    expect(settingsComplete(good)).toBe(true);
  });

  it("warns on each wrong field and blocks the connection test", () => {
    const bad = { ...good, telegram_token: "abc", chat_id: "1234", lynx_endpoint: "http://x.com" };
    const problems = checkSettings(bad);
    expect(problems.telegram_token).toContain("Formato errado");
    expect(problems.chat_id).toContain("-100");
    expect(problems.lynx_endpoint).toContain("https://");
    expect(settingsComplete(bad)).toBe(false);
  });

  it("accepts every Chat ID Telegram accepts, however it was pasted", () => {
    for (const chat_id of ["-1006088948850", " -100 6088948850 ", "−1006088948850", "-4567890123", "987654321", "@meucanal", "https://t.me/meucanal", '"-1006088948850"']) {
      expect(checkSettings({ ...good, chat_id }).chat_id, chat_id).toBeNull();
    }
    expect(normalizeChatId(" −100 6088948850\n")).toBe("-1006088948850");
    expect(normalizeChatId("https://t.me/meucanal")).toBe("@meucanal");
  });

  it("refuses an invite link as Chat ID and says what to use", () => {
    expect(checkSettings({ ...good, chat_id: "https://t.me/+AbCdEf123" }).chat_id).toContain("Link de convite");
  });
});
