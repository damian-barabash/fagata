import { createClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "../config";

export const db = createClient(SUPABASE_URL, SUPABASE_KEY);
export const loginEmail = (login: string) => `${login.trim().toLowerCase()}@fagatacanceltour.pl`;

export type Verdict = "human" | "suspect" | "bot" | "crawler";
export const VERDICTS: Record<Verdict, { one: string; many: string; color: string }> = {
  human: { one: "Człowiek", many: "Ludzie", color: "#5f7fc0" },
  suspect: { one: "Podejrzany", many: "Podejrzane", color: "#b3862f" },
  bot: { one: "Bot", many: "Boty", color: "#cf4a6a" },
  crawler: { one: "Wyszukiwarka", many: "Wyszukiwarki", color: "#8a8a84" },
};
export const ORDER: Verdict[] = ["human", "suspect", "bot", "crawler"];

export const FLAGS: Record<string, string> = {
  trap: "Otworzył ukryty odnośnik-pułapkę", noscript: "Brak JavaScriptu", tool_ua: "Skrypt zamiast przeglądarki",
  empty_ua: "Brak nazwy przeglądarki", headless: "Przeglądarka bez okna", webdriver: "Sterowanie automatyczne (WebDriver)",
  automation: "Ślady narzędzia do automatyzacji", direct_api: "Zapytanie z pominięciem strony", ua_mismatch: "Sprzeczna nazwa przeglądarki",
  soft_gpu: "Wirtualna karta graficzna", platform_mismatch: "System niezgodny z przeglądarką", no_touch: "Telefon bez ekranu dotykowego",
  no_languages: "Brak języków", no_window: "Okno o rozmiarze zero", no_accept_language: "Brak nagłówka języka",
  perm_mismatch: "Sprzeczne uprawnienia", untrusted_env: "Nietypowy Chrome", ip_hosting: "Adres z serwerowni", ip_proxy: "Proxy lub VPN",
  tz_mismatch: "Strefa czasowa inna niż kraj IP", burst: "Seria wejść w minutę", burst_high: "Zalew wejść w minutę", fake_crawler: "Podszywa się pod wyszukiwarkę",
};

export type Hit = {
  seq: number; id: string; created_at: string; kind: "visit" | "noscript" | "trap"; ip_text: string; ua: string; referrer: string; url: string;
  headers: Record<string, string>; client: Record<string, any>; fp: string; burst: number; prev_hash: string; hash: string;
  leave: Record<string, any> | null; info: Record<string, any> | null; ip_total: number; ip_suppressed: number;
  country_code: string | null; country: string | null; city: string | null; isp: string | null; asn: string | null;
  flags: string[]; score: number; verdict: Verdict;
};
type Row = { k: string; n: number; b: number };
export type Stats = {
  total: number; ips: number; bot_ips: number; traps: number; redirected: number; visits: number; suppressed: number;
  verdicts: Partial<Record<Verdict, number>>;
  series: ({ t: string } & Record<Verdict, number>)[];
  countries: Row[]; isps: Row[]; refs: Row[]; devices: Row[]; flags: { k: string; n: number }[];
  top_ips: { ip: string; n: number; b: number; cc: string | null; isp: string | null; last: string }[];
};

export type Range = "24H" | "7D" | "30D" | "12M";
export const RANGES: Record<Range, number> = { "24H": 1, "7D": 7, "30D": 30, "12M": 366 };
export const since = (r: Range) => new Date(Date.now() - RANGES[r] * 864e5).toISOString();

const names = new Intl.DisplayNames("pl", { type: "region" });
export const country = (code: string | null) => (code && /^[A-Z]{2}$/.test(code) ? names.of(code)! : "Nieustalony");
export const num = (n: number) => n.toLocaleString("pl-PL");
export const when = (t: string) => new Date(t).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function device(ua: string) {
  const os = /windows/i.test(ua) ? "Windows" : /iphone/i.test(ua) ? "iPhone" : /ipad/i.test(ua) ? "iPad" : /android/i.test(ua) ? "Android" : /mac os/i.test(ua) ? "macOS" : /linux/i.test(ua) ? "Linux" : "";
  const b = /instagram/i.test(ua) ? "Instagram" : /fban|fbav/i.test(ua) ? "Facebook" : /tiktok|musical_ly|bytedance/i.test(ua) ? "TikTok" : /edg\//i.test(ua) ? "Edge" : /opr\//i.test(ua) ? "Opera"
    : /firefox|fxios/i.test(ua) ? "Firefox" : /headlesschrome/i.test(ua) ? "Headless Chrome" : /chrome|crios/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "";
  return [b, os].filter(Boolean).join(", ") || ua.slice(0, 32) || "Nieznane";
}

export type Filter = { range: Range; verdict: Verdict | ""; q: string };
function query(f: Filter, count: boolean) {
  let q = db.from("hits_v").select("*", count ? { count: "exact" } : {}).gte("created_at", since(f.range));
  if (f.verdict) q = q.eq("verdict", f.verdict);
  const s = f.q.replace(/[^\p{L}\p{N} .:_-]/gu, "").trim();
  if (s) q = q.or(["ip_text", "isp", "country", "city", "ua", "referrer", "fp"].map((c) => `${c}.ilike."%${s}%"`).join(","));
  return q;
}
export const PAGE = 25;
export async function loadHits(f: Filter, page: number) {
  const { data, count, error } = await query(f, true).order("seq", { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
  if (error) throw error;
  return { rows: data as Hit[], count: count ?? 0 };
}

export async function exportCsv(f: Filter) {
  const rows: Hit[] = [];
  for (let last = 0; ;) {
    const { data, error } = await query(f, false).gt("seq", last).order("seq").limit(1000);
    if (error) throw error;
    rows.push(...(data as Hit[]));
    if (data.length < 1000) break;
    last = data[data.length - 1].seq;
  }
  const cols: [string, (h: Hit) => unknown][] = [
    ["nr", (h) => h.seq], ["id", (h) => h.id], ["czas_utc", (h) => h.created_at], ["czas_polska", (h) => when(h.created_at)], ["ip", (h) => h.ip_text],
    ["ocena", (h) => VERDICTS[h.verdict].one], ["punkty", (h) => h.score], ["powody", (h) => h.flags.map((x) => FLAGS[x] ?? x).join("; ")], ["rodzaj", (h) => h.kind],
    ["kraj", (h) => country(h.country_code)], ["region", (h) => h.info?.regionName], ["miasto", (h) => h.city], ["szer_geo", (h) => h.info?.lat], ["dl_geo", (h) => h.info?.lon],
    ["operator", (h) => h.isp], ["asn", (h) => h.asn], ["nazwa_dns", (h) => h.info?.reverse], ["serwerownia", (h) => h.info?.hosting], ["proxy_vpn", (h) => h.info?.proxy], ["siec_komorkowa", (h) => h.info?.mobile],
    ["wejsc_z_ip", (h) => h.ip_total], ["odsylacz", (h) => h.referrer], ["adres", (h) => h.url], ["przegladarka", (h) => h.ua], ["odcisk", (h) => h.fp],
    ["urzadzenie_json", (h) => JSON.stringify(h.client)], ["naglowki_json", (h) => JSON.stringify(h.headers)], ["zachowanie_json", (h) => JSON.stringify(h.leave)],
    ["skrot_poprzedni", (h) => h.prev_hash], ["skrot_sha256", (h) => h.hash],
  ];
  // Treść pochodzi od botów: apostrof blokuje wykonanie formuły w Excelu.
  const cell = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s) && typeof v !== "number") s = "'" + s; return `"${s.replaceAll('"', '""')}"`; };
  const csv = "\uFEFF" + [cols.map((c) => c[0]).join(";"), ...rows.map((h) => cols.map((c) => cell(c[1](h))).join(";"))].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `fagata-wejscia-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
