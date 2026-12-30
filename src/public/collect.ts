// Sygnały dostępne bez pytania przeglądarki o zgodę. Nic nie zapisujemy na urządzeniu.
import { TRACK_URL } from "../config";

const nav = navigator as Navigator & Record<string, any>;
const win = window as unknown as Record<string, any>;
const safe = <T,>(f: () => T): T | null => { try { return f(); } catch { return null; } };

const AUTOMATION = ["__playwright__binding__", "__pwInitScripts", "__puppeteer_evaluation_script__", "_phantom", "callPhantom", "__nightmare",
  "domAutomation", "domAutomationController", "_selenium", "__webdriver_evaluate", "__selenium_unwrapped", "__driver_evaluate", "_Selenium_IDE_Recorder"];

function gpu() {
  const gl = document.createElement("canvas").getContext("webgl");
  if (!gl) return null;
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

function canvasHash() {
  const c = document.createElement("canvas");
  c.width = 220; c.height = 40;
  const x = c.getContext("2d")!;
  x.font = "16px Arial"; x.fillStyle = "#e5108f"; x.fillRect(90, 4, 60, 24);
  x.fillStyle = "#063"; x.fillText("Fagata ąęł 2027 \u{1F3A4}", 4, 22);
  let h = 2166136261;
  for (const ch of c.toDataURL()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(16);
}

async function clientHints() {
  return await nav.userAgentData?.getHighEntropyValues?.(["architecture", "bitness", "model", "platformVersion", "fullVersionList"]) ?? null;
}
async function permMismatch() {
  if (!("Notification" in window) || !nav.permissions) return false;
  const p = await nav.permissions.query({ name: "notifications" });
  return Notification.permission === "denied" && p.state === "prompt";
}

const started = performance.now();
const seen = { moves: 0, touches: 0, keys: 0, untrusted: 0 };
const count = (k: "moves" | "touches" | "keys") => (e: Event) => { seen[k]++; if (!e.isTrusted) seen.untrusted++; };
addEventListener("pointermove", count("moves"), { passive: true });
addEventListener("touchstart", count("touches"), { passive: true });
addEventListener("keydown", count("keys"), { passive: true });

let hitId: string | null = null;
let left = false;

export async function sendVisit() {
  const limit = <T,>(p: Promise<T>) => Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(r, 250, null))]);
  const [hints, perm] = await Promise.all([limit(clientHints()), limit(permMismatch())]);
  const dt = Intl.DateTimeFormat().resolvedOptions();
  const client = {
    ua: nav.userAgent, platform: nav.platform, vendor: nav.vendor, hints,
    languages: [...(nav.languages ?? [])], locale: dt.locale, tz: dt.timeZone, tzOffset: -new Date().getTimezoneOffset(),
    screen: [screen.width, screen.height, screen.colorDepth], viewport: [innerWidth, innerHeight], outer: [outerWidth, outerHeight],
    dpr: devicePixelRatio, orientation: safe(() => screen.orientation.type),
    cores: nav.hardwareConcurrency ?? null, memory: nav.deviceMemory ?? null, touch: nav.maxTouchPoints ?? 0,
    gpu: safe(gpu), canvas: safe(canvasHash), pdf: nav.pdfViewerEnabled ?? null, plugins: nav.plugins?.length ?? null,
    connection: safe(() => ({ type: nav.connection.effectiveType, rtt: nav.connection.rtt, downlink: nav.connection.downlink })),
    dark: matchMedia("(prefers-color-scheme: dark)").matches, hover: matchMedia("(hover: hover)").matches,
    cookies: nav.cookieEnabled, dnt: nav.doNotTrack ?? null, gpc: nav.globalPrivacyControl ?? null,
    webdriver: nav.webdriver === true, automation: AUTOMATION.filter((k) => k in win), chromeObj: "chrome" in win, permMismatch: perm === true,
    visibility: document.visibilityState, framed: safe(() => self !== top), history: history.length, time: new Date().toISOString(),
  };
  // text/plain, żeby uniknąć dodatkowego zapytania CORS; keepalive przetrwa przejście na inną stronę.
  const r = await fetch(TRACK_URL, {
    method: "POST", keepalive: true, headers: { "content-type": "text/plain" },
    body: JSON.stringify({ url: location.href.slice(0, 2000), referrer: document.referrer.slice(0, 2000), client }),
  });
  hitId = (await r.json()).id;
}

export function sendLeave(reason: "auto" | "click" | "hide") {
  if (left || !hitId) return;
  left = true;
  navigator.sendBeacon(`${TRACK_URL}/leave`, JSON.stringify({ id: hitId, reason, ms: performance.now() - started, ...seen }));
}
addEventListener("pagehide", () => sendLeave("hide"));
