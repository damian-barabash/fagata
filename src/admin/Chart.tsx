import { useEffect, useRef, useState } from "react";
import { num, ORDER, VERDICTS, type Stats } from "./data";

function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 4, 5, 10].map((m) => m * p).find((m) => m >= v)!;
}
const topRound = (x: number, y: number, w: number, h: number) => {
  const r = Math.min(4, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};

export function Chart({ series, hourly }: { series: Stats["series"]; hourly: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(e.contentRect.width));
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  const H = 190, L = 40, B = 22, T = 8;
  const max = niceMax(Math.max(0, ...series.map((d) => ORDER.reduce((s, k) => s + d[k], 0))));
  const slot = (w - L) / Math.max(1, series.length);
  const bw = Math.min(24, Math.max(1, slot - 2));
  const y = (v: number) => (v / max) * (H - B - T);
  const label = (t: string, long = false) => new Date(t).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", ...(hourly ? { hour: "2-digit", minute: "2-digit", ...(long && { day: "numeric", month: "short" }) } : { day: "numeric", month: "short" }) });
  const every = Math.ceil(series.length / Math.max(1, Math.floor((w - L) / 64)));
  const h = hover === null ? null : series[hover];

  return (
    <div className="chart" ref={box} onPointerLeave={() => setHover(null)}>
      <svg width={w} height={H} role="img" aria-label="Wejścia w czasie według oceny">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={L} x2={w} y1={H - B - y(max * f)} y2={H - B - y(max * f)} stroke="#38383b" />
            <text x={L - 8} y={H - B - y(max * f) + 4} textAnchor="end">{num(max * f)}</text>
          </g>
        ))}
        {series.map((d, i) => {
          const x = L + i * slot + (slot - bw) / 2;
          const parts = ORDER.filter((k) => d[k] > 0);
          let base = H - B;
          return (
            <g key={d.t} opacity={hover === null || hover === i ? 1 : 0.45}>
              {parts.map((k, j) => {
                const full = y(d[k]);
                base -= full;
                const top = j === parts.length - 1;
                const hh = Math.max(1, full - (j ? 2 : 0));
                return top ? <path key={k} d={topRound(x, base, bw, hh)} fill={VERDICTS[k].color} /> : <rect key={k} x={x} y={base} width={bw} height={hh} fill={VERDICTS[k].color} />;
              })}
              {i % every === 0 && <text x={x + bw / 2} y={H - 5} textAnchor={i === 0 ? "start" : "middle"}>{label(d.t)}</text>}
              <rect x={L + i * slot} y={0} width={slot} height={H} fill="transparent" onPointerEnter={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      {h && (
        <div className="tip" style={{ left: Math.min(Math.max(0, L + (hover! + 0.5) * slot - 85), Math.max(0, w - 170)) }}>
          <b>{label(h.t, true)}</b>
          {ORDER.map((k) => <span key={k}><i style={{ background: VERDICTS[k].color }} />{VERDICTS[k].many}<em>{num(h[k])}</em></span>)}
        </div>
      )}
    </div>
  );
}
