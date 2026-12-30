import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/krona-one/latin.css";
import "@fontsource/krona-one/latin-ext.css";
import "./public.css";
import { DEFAULTS, loadSettings, type Settings } from "../config";
import { sendLeave, sendVisit } from "./collect";

const started = performance.now();
const visit = sendVisit().catch(() => {});
const settings = loadSettings();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function Cover({ name }: { name: Settings["cover"] }) {
  const src = (shape: string) => `/cover/${name}-${shape}.webp`;
  const klub = name === "klub";
  return (
    <picture className={`cover ${name}`}>
      <source media="(max-aspect-ratio: 4/5)" srcSet={src("portrait")} />
      {!klub && <source media="(max-aspect-ratio: 5/4)" srcSet={src("square")} />}
      {!klub && <source media="(min-aspect-ratio: 21/10)" srcSet={src("wide")} />}
      <img className="front" src={src("landscape")} alt={`FAGATA – Cancel Tour 2027, ${klub ? "Klub Studio, 29.01" : "Bristol, 22.01"}`} fetchPriority="high" />
    </picture>
  );
}

function App() {
  const [s, setS] = useState<Settings | null>(null);
  const [going, setGoing] = useState(true);

  useEffect(() => {
    // Okładka czeka na ustawienia najwyżej 700 ms, potem pokazujemy domyślną.
    Promise.race([settings, wait(700).then(() => DEFAULTS)]).then((v) => setS((p) => p ?? v));
    let cancelled = false;
    settings.then(async (v) => {
      setS(v);
      await wait(v.delay_ms - (performance.now() - started));
      await Promise.race([visit, wait(1200)]);
      if (cancelled) return;
      sendLeave("auto");
      location.replace(v.target_url);
    });
    const back = (e: PageTransitionEvent) => { if (e.persisted) setGoing(false); };
    addEventListener("pageshow", back);
    return () => { cancelled = true; removeEventListener("pageshow", back); };
  }, []);

  const host = s ? new URL(s.target_url).hostname.replace(/^www\./, "") : "";
  return (
    <main>
      {s && <Cover name={s.cover} />}
      <div className="panel" role="status">
        <p>{going ? "Przechodzimy do biletów" : "Bilety czekają"}</p>
        {going && <div className="bar"><i style={{ animationDuration: `${s?.delay_ms ?? DEFAULTS.delay_ms}ms` }} /></div>}
        <nav>
          {s && <a href={s.target_url} onClick={() => sendLeave("click")}>Otwórz {host}</a>}
          <a href="/prywatnosc/">Prywatność</a>
        </nav>
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
