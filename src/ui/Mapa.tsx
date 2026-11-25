// HU10 · Mapa esquemático del distrito (SVG, funciona sin conexión y sin servicios de teselas).
import { LIMITE_DISTRITO, CENTRO_SECTOR } from "../data/semilla";
import type { Solicitud, Almacen } from "../data/tipos";

const W = 800, H = 620;
const B = { latMin: -12.072, latMax: -12.026, lngMin: -77.03, lngMax: -76.964 };
export const px = (lat: number, lng: number): [number, number] => [((lng - B.lngMin) / (B.lngMax - B.lngMin)) * W, ((B.latMax - lat) / (B.latMax - B.latMin)) * H];
const COLOR: Record<string, string> = { alta: "#c0321f", media: "#d4870a", baja: "#1d7a43", sin: "#6b7785" };
const LETRA: Record<string, string> = { alta: "A", media: "M", baja: "B", sin: "?" };

export interface Capas { solicitudes: boolean; almacenes: boolean; sectores: boolean; atendidas: boolean }

export function Mapa({ solicitudes, almacenes, capas, seleccion, onSeleccion, alto = 520, rutas = [] }: {
  solicitudes: Solicitud[]; almacenes: Almacen[]; capas: Capas; seleccion?: string | null; onSeleccion?: (id: string) => void; alto?: number; rutas?: { de: [number, number]; a: [number, number] }[];
}) {
  const visibles = solicitudes.filter((s) => s.estado !== "cerrada" && (capas.atendidas || s.estado !== "atendida"));
  const poli = LIMITE_DISTRITO.map(([la, ln]) => px(la, ln).join(",")).join(" ");
  const vias: [string, [number, number][]][] = [
    ["Av. Riva Agüero", [[-12.038, -77.025], [-12.041, -76.968]]],
    ["Av. Nicolás Ayllón", [[-12.062, -77.012], [-12.053, -76.968]]],
    ["Vía de Evitamiento", [[-12.031, -77.019], [-12.064, -77.004]]],
    ["Av. César Vallejo", [[-12.033, -76.996], [-12.066, -76.985]]],
  ];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mapa" style={{ height: alto }} role="img" aria-label={`Mapa esquemático de El Agustino con ${visibles.length} solicitudes activas y ${almacenes.length} almacenes`}>
      <rect width={W} height={H} fill="#e9eef2" />
      <path d={`M0,40 C200,10 420,70 600,30 C700,10 760,30 ${W},20 L${W},0 L0,0Z`} fill="#b9d7ea" />
      <text x="20" y="24" fontSize="14" fill="#4f7d99" fontStyle="italic">Río Rímac</text>
      <polygon points={poli} fill="#f7f4ec" stroke="#e85d2a" strokeWidth="3" strokeDasharray="10 6" />
      {vias.map(([n, pts]) => { const [a, b] = pts.map(([la, ln]) => px(la, ln)); return <g key={n}><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#fff" strokeWidth="10" /><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#cfd6de" strokeWidth="1" /><text x={(a[0] + b[0]) / 2 + 6} y={(a[1] + b[1]) / 2 - 8} fontSize="12" fill="#7d8a96">{n}</text></g>; })}
      {capas.sectores && Object.entries(CENTRO_SECTOR).map(([n, [la, ln]]) => { const [x, y] = px(la, ln); return <g key={n}><circle cx={x} cy={y} r="46" fill="#e3dccb" opacity=".55" /><text x={x} y={y - 50} fontSize="13" textAnchor="middle" fill="#4d5966" fontWeight="bold">{n}</text></g>; })}
      {rutas.map((r, i) => { const a = px(...r.de), b = px(...r.a); return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#1f5bc4" strokeWidth="3" strokeDasharray="2 7" strokeLinecap="round" />; })}
      {capas.almacenes && almacenes.map((a) => { const [x, y] = px(a.lat, a.lng); return <g key={a.id} className="almacen"><rect x={x - 11} y={y - 11} width="22" height="22" rx="4" fill="#1d4467" /><path d={`M${x - 6},${y + 6} V${y - 1} L${x},${y - 7} L${x + 6},${y - 1} V${y + 6} Z`} fill="#fff" /><text x={x} y={y + 26} fontSize="12" textAnchor="middle" fill="#1d4467" fontWeight="bold">{a.nombre}</text></g>; })}
      {capas.solicitudes && visibles.map((s, i) => {
        const k = s.prioridad ?? "sin"; let [x, y] = px(s.lat, s.lng); x += (i % 3) * 7 - 7; y += (i % 2) * 7 - 3;
        const sel = seleccion === s.id;
        return <g key={s.id} className={`marcador marcador-${k}`} data-id={s.id} tabIndex={0} role="button" aria-label={`${s.id}: ${s.necesidad}, prioridad ${s.prioridad ?? "sin clasificar"}, ${s.estado}`} style={{ cursor: "pointer" }}
          onClick={() => onSeleccion?.(s.id)} onKeyDown={(e) => { if (e.key === "Enter") onSeleccion?.(s.id); }}>
          <circle cx={x} cy={y} r={sel ? 26 : 20} fill={COLOR[k]} opacity=".18" />
          <circle cx={x} cy={y} r="12" fill={COLOR[k]} stroke="#fff" strokeWidth={sel ? 4 : 2.5} />
          <text x={x} y={y + 4.5} fontSize="12" textAnchor="middle" fill="#fff" fontWeight="bold">{LETRA[k]}</text>
          {sel && <text x={x + 16} y={y - 12} fontSize="13" fontWeight="bold" fill="#1d2733">{s.id}</text>}
        </g>;
      })}
      <g transform={`translate(${W - 40},${H - 40})`}><circle r="18" fill="#fff" stroke="#c9d3de" /><text x="-5" y="-1" fontSize="13" fontWeight="bold" fill="#1d4467">N</text><path d="M0,4 L-5,12 L5,12Z" fill="#1d4467" /></g>
      <text x="14" y={H - 12} fontSize="11" fill="#7a8794">Mapa esquemático referencial (límite aproximado, no oficial)</text>
    </svg>
  );
}

export function LeyendaMapa() {
  return <div className="leyenda" aria-label="Leyenda del mapa">
    <span><i style={{ background: COLOR.alta }} />A = prioridad alta</span><span><i style={{ background: COLOR.media }} />M = media</span>
    <span><i style={{ background: COLOR.baja }} />B = baja</span><span><i style={{ background: COLOR.sin }} />? = sin clasificar</span>
    <span><i style={{ background: "#1d4467", borderRadius: 3 }} />Almacén</span>
  </div>;
}
