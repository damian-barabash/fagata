// Punktacja sygnałów z przeglądarki. Sygnały adresu IP (serwerownia, proxy, seria wejść)
// dolicza widok hits_v, bo są znane dopiero po zapisie.
type Client = Record<string, any>;

const WEIGHTS = {
  trap: 80, noscript: 40, tool_ua: 80, empty_ua: 60, headless: 70, webdriver: 70, automation: 70,
  direct_api: 60, ua_mismatch: 40, soft_gpu: 30, platform_mismatch: 30, no_touch: 30,
  no_languages: 25, no_window: 25, no_accept_language: 20, perm_mismatch: 25, untrusted_env: 15,
} as const;
export type Flag = keyof typeof WEIGHTS;

const ORIGINS = /^(https:\/\/(www\.)?fagatacanceltour\.pl|http:\/\/localhost:\d+)$/;

export function score(kind: string, ua: string, h: Headers, c: Client) {
  const f = new Set<Flag>();
  const mobile = /(iphone|ipad|android)/i.test(ua);

  if (kind === "trap") f.add("trap");
  if (kind === "noscript") f.add("noscript");
  if (!ua) f.add("empty_ua");
  else if (/(curl|wget|python|aiohttp|httpx|scrapy|go-http|okhttp|java\/|libwww|axios|node-fetch|undici|^node$|ruby|php|postman|insomnia)/i.test(ua)) f.add("tool_ua");
  if (/(headless|phantomjs|electron|puppeteer|playwright)/i.test(ua)) f.add("headless");
  if (!h.get("accept-language")) f.add("no_accept_language");

  if (kind === "visit") {
    if (!ORIGINS.test(h.get("origin") ?? "")) f.add("direct_api");
    if (c.webdriver === true) f.add("webdriver");
    if (Array.isArray(c.automation) && c.automation.length) f.add("automation");
    if (typeof c.ua === "string" && c.ua !== ua) f.add("ua_mismatch");
    if (/(swiftshader|llvmpipe|softpipe|virtualbox|vmware)/i.test(String(c.gpu ?? ""))) f.add("soft_gpu");
    if (!Array.isArray(c.languages) || !c.languages.length) f.add("no_languages");
    if (Array.isArray(c.outer) && c.outer[0] === 0 && c.outer[1] === 0 && !mobile) f.add("no_window");
    if (c.permMismatch === true) f.add("perm_mismatch");
    const p = String(c.platform ?? "");
    if ((/windows nt/i.test(ua) && p && !/^win/i.test(p)) || (/iphone/i.test(ua) && p && !/^iphone/i.test(p)) ||
      (/android/i.test(ua) && /^(win|mac)/i.test(p))) f.add("platform_mismatch");
    if (/(iphone|android.+mobile)/i.test(ua) && c.touch === 0) f.add("no_touch");
    if (/chrome\/\d/i.test(ua) && !mobile && c.chromeObj === false) f.add("untrusted_env");
  }
  return { flags: [...f], score: Math.min(100, [...f].reduce((s, k) => s + WEIGHTS[k], 0)) };
}
