// deno test --no-check supabase/functions/t/score.test.ts
import { score } from "./score.ts";
const human = new Headers({ origin: "https://fagatacanceltour.pl", "accept-language": "pl" });
const base = { webdriver: false, automation: [], languages: ["pl-PL"], outer: [1200, 800], chromeObj: true };
const cases: [string, string, Record<string, unknown>][] = [
  ["iPhone Instagram", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 390.0", { platform: "iPhone", touch: 5, outer: [0, 0], gpu: "Apple GPU", chromeObj: false }],
  ["Android WebView", "Mozilla/5.0 (Linux; Android 15; SM-S921B; wv) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36 [FBAN/FB4A]", { platform: "Linux armv81", touch: 5, gpu: "Adreno 750", chromeObj: false }],
  ["Windows Chrome", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36", { platform: "Win32", touch: 0, gpu: "ANGLE (NVIDIA)" }],
  ["Mac Safari", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15", { platform: "MacIntel", touch: 0, chromeObj: false }],
];
for (const [name, ua, extra] of cases) {
  Deno.test(`człowiek: ${name}`, () => {
    const r = score("visit", ua, human, { ...base, ua, ...extra });
    if (r.score !== 0) throw new Error(JSON.stringify(r));
  });
}
Deno.test("bot: WebDriver, curl, pułapka", () => {
  const ua = cases[2][1];
  if (score("visit", ua, human, { ...base, ua, webdriver: true }).score < 60) throw new Error("webdriver");
  if (score("visit", "curl/8", new Headers(), {}).score < 60) throw new Error("curl");
  if (score("trap", ua, human, {}).score < 60) throw new Error("trap");
});
