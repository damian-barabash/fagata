// Rejestr wejść. Trasy: POST /t (wejście), POST /t/leave (zachowanie przed przekierowaniem),
// GET /t/px i /t/go (przeglądarki bez JS), GET /t/trap (ukryty odnośnik, w który klikają tylko automaty).
import { createClient } from "npm:@supabase/supabase-js@2";
import { score } from "./score.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const CORS = { "access-control-allow-origin": "*", "cache-control": "no-store" };
const FALLBACK = "https://www.kupbilecik.pl/pl/event/234139/czestochowa/fagata";
const MAX_BODY = 16_000;
const KEEP = /^(user-agent|accept|accept-language|accept-encoding|referer|origin|sec-.*|dnt|cf-ray|x-requested-with|via|priority)$/;
const GIF = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (c) => c.charCodeAt(0));

const str = (v: unknown, n: number) => (typeof v === "string" ? v.replaceAll("\u0000", "").slice(0, n) : "");

async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 24);
}

async function readJson(req: Request): Promise<Record<string, any> | null> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return null;
  const text = await req.text();
  if (text.length > MAX_BODY) return null;
  try {
    const v = JSON.parse(text.replaceAll("\\u0000", ""));
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

async function record(req: Request, kind: "visit" | "noscript" | "trap", body: Record<string, any> = {}) {
  // cf-connecting-ip ustawia Cloudflare przed Supabase; klient nie może go podrobić.
  const ip = req.headers.get("cf-connecting-ip");
  if (!ip) return null;
  const ua = str(req.headers.get("user-agent"), 1000);
  const headers = Object.fromEntries([...req.headers].filter(([k]) => KEEP.test(k)).map(([k, v]) => [k, v.slice(0, 1000)]));
  const client = body.client && typeof body.client === "object" ? body.client : {};
  const s = score(kind, ua, req.headers, client);
  const c = client as Record<string, unknown>;
  const { data, error } = await db.rpc("record_hit", {
    p: {
      kind, ip, ua, headers, client,
      referrer: str(body.referrer, 2000) || (kind === "visit" ? "" : headers.referer ?? ""),
      url: str(body.url, 2000),
      fp: kind === "visit"
        ? await sha(JSON.stringify([ua, c.canvas, c.gpu, c.screen, c.dpr, c.cores, c.memory, c.platform, c.languages, c.tz]))
        : "",
      flags: s.flags, score: s.score,
    },
  });
  if (error) console.error("record_hit", error.message);
  EdgeRuntime.waitUntil(enrich());
  return data as string | null;
}

// Kraj, miasto, operator, serwerownia/proxy: ip-api.com, paczkami po 100 adresów.
async function enrich() {
  const { data: ips } = await db.rpc("claim_ips");
  if (!ips?.length) return;
  const key = Deno.env.get("IPAPI_KEY");
  const base = key ? "https://pro.ip-api.com/batch" : "http://ip-api.com/batch";
  const fields = "status,message,country,countryCode,regionName,city,lat,lon,timezone,isp,org,as,asname,reverse,mobile,proxy,hosting,query";
  const r = await fetch(`${base}?fields=${fields}${key ? `&key=${key}` : ""}`, { method: "POST", body: JSON.stringify(ips) });
  if (!r.ok) return console.error("ip-api", r.status);
  for (const { query, ...info } of await r.json()) {
    await db.from("ip_info").update({ info, fetched_at: new Date().toISOString() }).eq("ip", query);
  }
}

async function target() {
  const { data } = await db.from("settings").select("target_url").single();
  return data?.target_url ?? FALLBACK;
}
const redirect = (url: string) => new Response(null, { status: 302, headers: { ...CORS, location: url } });

Deno.serve(async (req) => {
  const route = new URL(req.url).pathname.replace(/^.*\/t(?=\/|$)/, "").replace(/\/$/, "");
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: { ...CORS, "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type" } });
  }
  if (req.method === "POST" && route === "") {
    const body = await readJson(req);
    if (!body) return new Response(null, { status: 400, headers: CORS });
    return Response.json({ id: await record(req, "visit", body) }, { headers: CORS });
  }
  if (req.method === "POST" && route === "/leave") {
    const b = await readJson(req);
    if (!b || !/^[0-9a-f-]{36}$/.test(b.id ?? "")) return new Response(null, { status: 400, headers: CORS });
    const n = (v: unknown) => (Number.isFinite(v) ? Math.min(Math.max(Math.round(v as number), 0), 1e7) : 0);
    await db.from("leaves").upsert({
      hit_id: b.id,
      data: { reason: ["auto", "click", "hide"].includes(b.reason) ? b.reason : "hide", ms: n(b.ms), moves: n(b.moves), touches: n(b.touches), keys: n(b.keys), untrusted: n(b.untrusted) },
    }, { onConflict: "hit_id", ignoreDuplicates: true });
    return new Response(null, { status: 204, headers: CORS });
  }
  if (req.method === "GET" && route === "/px") {
    await record(req, "noscript");
    return new Response(GIF, { headers: { ...CORS, "content-type": "image/gif" } });
  }
  if (req.method === "GET" && route === "/go") {
    // Ten sam gość bez JS zwykle pobrał już piksel; nie liczymy go dwa razy.
    const { count } = await db.from("hits").select("seq", { count: "exact", head: true })
      .eq("ip", req.headers.get("cf-connecting-ip") ?? "0.0.0.0").eq("ua", str(req.headers.get("user-agent"), 1000))
      .gte("created_at", new Date(Date.now() - 60_000).toISOString());
    if (!count) await record(req, "noscript");
    return redirect(await target());
  }
  if (req.method === "GET" && route === "/trap") {
    await record(req, "trap");
    return redirect(await target());
  }
  return new Response(null, { status: 404, headers: CORS });
});
