import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/kode-mono/latin-400.css";
import "@fontsource/kode-mono/latin-ext-400.css";
import "@fontsource/kode-mono/latin-500.css";
import "@fontsource/kode-mono/latin-ext-500.css";
import "./admin.css";
import { DEFAULTS, type Settings } from "../config";
import { Chart } from "./Chart";
import { country, db, device, exportCsv, FLAGS, loadHits, loginEmail, num, ORDER, PAGE, RANGES, since, VERDICTS, when, type Filter, type Hit, type Range, type Stats, type Verdict } from "./data";

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function Login({ onDone }: { onDone: () => void }) {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    const { error } = await db.auth.signInWithPassword({ email: loginEmail(String(f.get("login"))), password: String(f.get("password")) });
    setBusy(false);
    if (error) setErr(error.status === 429 ? "Za dużo prób. Odczekaj chwilę." : error.status === 400 ? "Nieprawidłowy login lub hasło." : "Brak połączenia. Spróbuj ponownie.");
    else onDone();
  }
  return (
    <form className="login card" onSubmit={submit}>
      <Dots />
      <h1>Panel wejść</h1>
      <label>Login<input name="login" autoComplete="username" autoCapitalize="none" required autoFocus /></label>
      <label>Hasło<input name="password" type="password" autoComplete="current-password" required /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="primary" disabled={busy}>{busy ? "Logowanie" : "Zaloguj"}</button>
    </form>
  );
}

const Dots = () => <svg className="dots" width="22" height="22" aria-hidden="true">{[1, 9, 17].flatMap((x) => [1, 9, 17].map((y) => <rect key={`${x}${y}`} x={x} y={y} width="4" height="4" fill="currentColor" />))}</svg>;
const Badge = ({ v }: { v: Verdict }) => <span className="badge"><i style={{ background: VERDICTS[v].color }} />{VERDICTS[v].one}</span>;

function Tile({ title, value, side, cls = "", children }: { title: string; value: ReactNode; side?: ReactNode; cls?: string; children?: ReactNode }) {
  return <section className={`card tile ${cls}`}><h2>{title}</h2><div className="big"><strong>{value}</strong>{side && <span>{side}</span>}</div>{children}</section>;
}

function Ring({ s }: { s: Stats }) {
  const share = pct(s.verdicts.bot ?? 0, s.total), r = 74, c = 2 * Math.PI * r;
  return (
    <section className="card ring" aria-label={`Udział botów ${share}%`}>
      <svg viewBox="0 0 170 170">
        <circle cx="85" cy="85" r={r} fill="none" stroke="#38383b" strokeWidth="7" />
        <circle cx="85" cy="85" r={r} fill="none" stroke={VERDICTS.bot.color} strokeWidth="7" strokeDasharray={`${(c * share) / 100} ${c}`} transform="rotate(-90 85 85)" />
      </svg>
      <div><strong>{share}%</strong><span>Udział botów</span></div>
    </section>
  );
}

function List({ title, rows, total, name = (k) => k }: { title: string; rows: { k: string; n: number; b?: number }[]; total: number; name?: (k: string) => string }) {
  return (
    <section className="card list">
      <h2>{title}</h2>
      {!rows.length && <p className="mute">Brak danych w tym okresie.</p>}
      <ul>{rows.map((r) => (
        <li key={r.k} title={r.b === undefined ? undefined : `${name(r.k)}: ${num(r.n)}, w tym boty ${num(r.b)}`}>
          <span>{name(r.k)}</span><em>{num(r.n)}</em>
          <div className="meter"><i style={{ width: `${(r.n / Math.max(1, total)) * 100}%` }} /></div>
        </li>
      ))}</ul>
    </section>
  );
}

function SettingsCard() {
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const cols = Object.keys(DEFAULTS).join(",");
  useEffect(() => { db.from("settings").select(cols).single().then(({ data }) => data && setS(data as unknown as Settings)); }, []);
  if (!s) return <section className="card light settings"><h2>Przekierowanie</h2><p>Wczytywanie ustawień</p></section>;
  const set = (p: Partial<Settings>) => { setS({ ...s, ...p }); setMsg(null); };
  async function save(e: FormEvent) {
    e.preventDefault();
    const url = s!.target_url.trim();
    let u: URL | null = null;
    try { u = new URL(url); } catch { /* zgłaszamy niżej */ }
    if (u?.protocol !== "https:") return setMsg({ ok: false, t: "Podaj pełny adres zaczynający się od https://" });
    if (/(^|\.)fagatacanceltour\.pl$/.test(u.hostname)) return setMsg({ ok: false, t: "Ten adres prowadzi z powrotem na tę stronę. Podaj adres sprzedaży biletów." });
    const { data, error } = await db.from("settings").update({ ...s!, target_url: u.href, updated_at: new Date().toISOString() }).eq("id", 1).select("id");
    if (error || !data?.length) setMsg({ ok: false, t: "Nie zapisano. Odśwież stronę i spróbuj ponownie." });
    else { setS({ ...s!, target_url: u.href }); setMsg({ ok: true, t: "Zapisano. Nowe wejścia już z tego korzystają." }); }
  }
  return (
    <form className="card light settings" onSubmit={save}>
      <h2>Przekierowanie</h2>
      <label className="wide">Adres sprzedaży biletów<input type="url" value={s.target_url} onChange={(e) => set({ target_url: e.target.value })} required maxLength={2000} /></label>
      <label>Okładka
        <select value={s.cover} onChange={(e) => set({ cover: e.target.value as Settings["cover"] })}>
          <option value="bristol">Bristol, 22.01</option><option value="klub">Klub Studio, 29.01</option>
        </select>
      </label>
      <label>Czas okładki
        <select value={s.delay_ms} onChange={(e) => set({ delay_ms: Number(e.target.value) })}>
          {[...new Set([1200, 1700, 2200, 3000, 4000, s.delay_ms])].sort((a, b) => a - b).map((v) => <option key={v} value={v}>{(v / 1000).toLocaleString("pl-PL")} s</option>)}
        </select>
      </label>
      <label>Administrator danych<input value={s.controller_name} onChange={(e) => set({ controller_name: e.target.value })} placeholder="Nazwa firmy" maxLength={300} /></label>
      <label>Kontakt w sprawie danych<input value={s.controller_contact} onChange={(e) => set({ controller_contact: e.target.value })} placeholder="Adres e-mail" maxLength={300} /></label>
      <div className="wide row"><button className="dark">Zapisz</button>{msg && <p role="status">{msg.t}</p>}</div>
    </form>
  );
}

function Details({ h, onClose, onIp }: { h: Hit; onClose: () => void; onIp: (ip: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current!.showModal(); }, []);
  const c = h.client, i = h.info ?? {};
  const yes = (v: unknown) => (v === true ? "Tak" : v === false ? "Nie" : null);
  const group = (title: string, rows: [string, unknown][]) => {
    const r = rows.filter(([, v]) => v !== null && v !== undefined && v !== "");
    return r.length > 0 && <section><h3>{title}</h3><dl>{r.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl></section>;
  };
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div className="sheet">
        <header><div><h2>{h.ip_text}</h2><p><Badge v={h.verdict} /> {h.score}/100 pkt</p></div><button onClick={() => ref.current!.close()}>Zamknij</button></header>
        <section><h3>Dlaczego taka ocena</h3>{h.flags.length ? <ul className="reasons">{h.flags.map((f) => <li key={f}>{FLAGS[f] ?? f}</li>)}</ul> : <p className="mute">Brak podejrzanych sygnałów.</p>}
          <div className="row"><button onClick={() => { onIp(h.ip_text); ref.current!.close(); }}>Wszystkie wejścia z tego IP</button><a className="btn" href={`https://stat.ripe.net/${encodeURIComponent(h.ip_text)}`} target="_blank" rel="noreferrer">Właściciel w RIPE</a></div>
        </section>
        {group("Wejście", [["Czas (Polska)", when(h.created_at)], ["Czas (UTC)", h.created_at], ["Rodzaj", { visit: "Strona", noscript: "Bez JavaScriptu", trap: "Pułapka" }[h.kind]], ["Adres", h.url], ["Odsyłacz", h.referrer || "Bezpośrednio"], ["Wejść z IP w minucie", h.burst], ["Wejść z IP łącznie", h.ip_total], ["Pominięte przy zalewie", h.ip_suppressed || null]])}
        {group("Sieć i położenie", [["Kraj", h.country_code && country(h.country_code)], ["Region", i.regionName], ["Miasto", i.city], ["Współrzędne", i.lat !== undefined ? `${i.lat}, ${i.lon}` : null], ["Operator", i.isp], ["Organizacja", i.org], ["ASN", i.as], ["Nazwa DNS", i.reverse], ["Serwerownia", yes(i.hosting)], ["Proxy lub VPN", yes(i.proxy)], ["Sieć komórkowa", yes(i.mobile)]])}
        {h.kind === "visit" && group("Urządzenie", [["Urządzenie", device(h.ua)], ["Model", c.hints?.model], ["Platforma", c.platform], ["Ekran", c.screen?.join?.(" × ")], ["Okno", c.viewport?.join?.(" × ")], ["Skala", c.dpr], ["Rdzenie", c.cores], ["Pamięć (GB)", c.memory], ["Grafika", c.gpu], ["Punkty dotyku", c.touch], ["Języki", c.languages?.join?.(", ")], ["Strefa czasowa", c.tz], ["Łącze", c.connection?.type], ["Odcisk urządzenia", h.fp]])}
        {h.leave && group("Zachowanie", [["Zakończenie", ({ auto: "Automatyczne przejście", click: "Kliknięcie", hide: "Zamknięcie strony" } as any)[h.leave.reason]], ["Czas na stronie", `${(h.leave.ms / 1000).toLocaleString("pl-PL")} s`], ["Ruchy wskaźnika", h.leave.moves], ["Dotknięcia", h.leave.touches], ["Klawisze", h.leave.keys]])}
        {group("Dowód", [["Numer wpisu", h.seq], ["Identyfikator", h.id], ["Skrót SHA-256", h.hash], ["Skrót poprzedniego", h.prev_hash]])}
        <section><h3>User-Agent</h3><pre>{h.ua || "Pusty"}</pre></section>
        <details><summary>Surowe dane</summary><pre>{JSON.stringify({ headers: h.headers, client: h.client, info: h.info, leave: h.leave }, null, 2)}</pre></details>
      </div>
    </dialog>
  );
}

function Dashboard({ onOut }: { onOut: () => void }) {
  const [f, setF] = useState<Filter>({ range: "7D", verdict: "", q: "" });
  const [text, setText] = useState("");
  const [page, setPage] = useState(0);
  const [s, setS] = useState<Stats | null>(null);
  const [hits, setHits] = useState<{ rows: Hit[]; count: number } | null>(null);
  const [open, setOpen] = useState<Hit | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [tick, setTick] = useState(0);
  const table = useRef<HTMLElement>(null);
  const hourly = f.range === "24H";

  useEffect(() => { const t = setInterval(() => document.visibilityState === "visible" && setTick((x) => x + 1), 30_000); return () => clearInterval(t); }, []);
  useEffect(() => { const t = setTimeout(() => { setF((p) => (p.q === text ? p : { ...p, q: text })); }, 350); return () => clearTimeout(t); }, [text]);
  useEffect(() => { setPage(0); }, [f]);
  useEffect(() => {
    let live = true;
    db.rpc("stats", { p_from: since(f.range), p_bucket: hourly ? "hour" : "day" }).then(({ data, error }) => {
      if (!live) return;
      if (error) setErr("Nie udało się wczytać statystyk. Odśwież stronę.");
      else { setErr(""); setS(data as Stats); }
    });
    return () => { live = false; };
  }, [f.range, tick]);
  useEffect(() => {
    let live = true;
    loadHits(f, page).then((h) => live && setHits(h), () => live && setErr("Nie udało się wczytać listy wejść. Odśwież stronę."));
    return () => { live = false; };
  }, [f, page, tick]);

  const showIp = useCallback((ip: string) => { setText(ip); setF((p) => ({ ...p, q: ip, verdict: "" })); table.current?.scrollIntoView({ behavior: "smooth" }); }, []);
  async function run(label: string, job: () => Promise<string>) {
    setNote(label);
    try { setNote(await job()); } catch { setNote("Nie udało się. Spróbuj ponownie."); }
  }
  const verify = () => run("Sprawdzanie rejestru", async () => {
    const { data, error } = await db.rpc("verify_chain");
    if (error) throw error;
    return data.broken_seq ? `Rejestr naruszony od wpisu nr ${data.broken_seq}.` : `Rejestr nienaruszony. Sprawdzone wpisy: ${num(data.checked)}.`;
  });

  return (
    <div className="app">
      <header className="top">
        <Dots />
        <h1>Fagata Cancel Tour</h1>
        {s && <dl className="ticker">
          <div><dt>Boty</dt><dd>{num(s.verdicts.bot ?? 0)}</dd></div>
          <div><dt>Pułapki</dt><dd>{num(s.traps)}</dd></div>
          <div><dt>Pominięte</dt><dd>{num(s.suppressed)}</dd></div>
        </dl>}
        <div className="seg" role="group" aria-label="Okres">{(Object.keys(RANGES) as Range[]).map((r) => <button key={r} aria-pressed={f.range === r} onClick={() => setF({ ...f, range: r })}>{r}</button>)}</div>
        <button onClick={onOut}>Wyloguj</button>
      </header>
      {err && <p className="err card" role="alert">{err}</p>}
      {!s ? <p className="card">{err ? "Brak danych" : "Wczytywanie"}</p> : (
        <div className="bento">
          <Tile cls="blue a" title="Wejścia" value={num(s.total)} side={`/ ${f.range}`} />
          <Tile cls="b" title="Unikalne IP" value={num(s.ips)} side={`/ ${num(s.bot_ips)} botów`} />
          <Tile cls="c" title="Przekierowani" value={num(s.redirected)} side={`/ ${num(s.visits)}`}>
            <div className="meter"><i style={{ width: `${pct(s.redirected, s.visits)}%` }} /></div>
            <p className="foot"><span>Podejrzane wejścia</span><em>{num(s.verdicts.suspect ?? 0)}</em></p>
          </Tile>
          <section className="card d">
            <div className="head"><h2>Wejścia w czasie</h2><ul className="legend">{ORDER.map((k) => <li key={k}><i style={{ background: VERDICTS[k].color }} />{VERDICTS[k].many} <em>{num(s.verdicts[k] ?? 0)}</em></li>)}</ul></div>
            <Chart series={s.series} hourly={hourly} />
          </section>
          <section className="card e">
            <div className="head"><h2>Najaktywniejsze adresy IP</h2><span className="mute">boty / wszystkie</span></div>
            {!s.top_ips.length && <p className="mute">Brak wejść w tym okresie.</p>}
            <ol className="ips">{s.top_ips.map((x) => <li key={x.ip}><button onClick={() => showIp(x.ip)}><b>{x.ip}</b><span>{[x.cc, x.isp].filter(Boolean).join(", ") || "Ustalanie operatora"}</span><em>{num(x.b)} / {num(x.n)}</em></button></li>)}</ol>
          </section>
          <Ring s={s} />
          <List title="Kraje" rows={s.countries} total={s.total} name={country} />
          <List title="Operatorzy" rows={s.isps} total={s.total} />
          <List title="Źródła" rows={s.refs} total={s.total} />
          <List title="Urządzenia" rows={s.devices} total={s.total} />
          <List title="Sygnały botów" rows={s.flags} total={s.total} name={(k) => FLAGS[k] ?? k} />
          <SettingsCard />
        </div>
      )}
      <section className="card log" ref={table}>
        <div className="head">
          <h2>Rejestr wejść {hits && <em>{num(hits.count)}</em>}</h2>
          <div className="row">
            <input type="search" placeholder="IP, operator, miasto" aria-label="Szukaj" value={text} onChange={(e) => setText(e.target.value)} />
            <select aria-label="Ocena" value={f.verdict} onChange={(e) => setF({ ...f, verdict: e.target.value as Filter["verdict"] })}><option value="">Wszystkie oceny</option>{ORDER.map((k) => <option key={k} value={k}>{VERDICTS[k].many}</option>)}</select>
            <button onClick={verify}>Sprawdź rejestr</button>
            <button className="primary" onClick={() => run("Przygotowywanie pliku", async () => { await exportCsv(f); return "Plik CSV pobrany."; })}>Pobierz CSV</button>
          </div>
        </div>
        {note && <p className="note" role="status">{note}</p>}
        <div className="scroll">
          <table>
            <thead><tr><th>Czas</th><th>IP</th><th>Ocena</th><th>Pkt</th><th>Położenie</th><th>Operator</th><th>Urządzenie</th><th>Źródło</th></tr></thead>
            <tbody>{hits?.rows.map((h) => (
              <tr key={h.id} onClick={() => setOpen(h)}>
                <td>{when(h.created_at)}</td><td><button className="link">{h.ip_text}</button></td><td><Badge v={h.verdict} /></td><td>{h.score}</td>
                <td>{[h.city, h.country_code].filter(Boolean).join(", ") || "Ustalanie"}</td><td className="cut">{h.isp ?? ""}</td><td className="cut">{device(h.ua)}</td><td className="cut">{h.referrer.replace(/^https?:\/\/(www\.)?/, "") || "Bezpośrednio"}</td>
              </tr>))}</tbody>
          </table>
          {hits && !hits.rows.length && <p className="mute">Brak wejść dla wybranych filtrów.</p>}
        </div>
        {hits && hits.count > PAGE && <div className="row pager"><button disabled={!page} onClick={() => setPage(page - 1)}>Nowsze</button><span>{page + 1} / {Math.ceil(hits.count / PAGE)}</span><button disabled={(page + 1) * PAGE >= hits.count} onClick={() => setPage(page + 1)}>Starsze</button></div>}
      </section>
      {open && <Details h={open} onClose={() => setOpen(null)} onIp={showIp} />}
    </div>
  );
}

function App() {
  const [state, setState] = useState<"load" | "out" | "in">("load");
  useEffect(() => {
    db.auth.getSession().then(({ data }) => setState(data.session ? "in" : "out"));
    const { data } = db.auth.onAuthStateChange((e) => { if (e === "SIGNED_OUT") setState("out"); });
    return () => data.subscription.unsubscribe();
  }, []);
  if (state === "load") return null;
  return state === "in" ? <Dashboard onOut={() => db.auth.signOut()} /> : <Login onDone={() => setState("in")} />;
}
createRoot(document.getElementById("root")!).render(<App />);
