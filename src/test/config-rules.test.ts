import { describe, expect, it } from "vitest";

import { checkSettings, settingsComplete, type SettingsInput } from "@/lib/config-rules";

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
});
