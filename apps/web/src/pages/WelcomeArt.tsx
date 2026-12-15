/* D-14e · Gráficos en movimiento de la bienvenida. Todo es vector y CSS en loop (onboarding.css),
   con transform y opacity, y se detiene con prefers-reduced-motion. */
import type { ComponentType, CSSProperties, ReactNode } from "react";
import { Building2, CalendarDays, Check, ClipboardCheck, Crown, Globe, Medal, QrCode, Trophy, Wallet, Wifi, WifiOff } from "lucide-react";
import { Avatar } from "../components/Avatar.tsx";
import { Whistle } from "../components/Stadium.tsx";

const STAR = "M50 0C54 19 81 46 100 50C81 54 54 81 50 100C46 81 19 54 0 50C19 46 46 19 50 0Z";
const vars = (v: Record<string, string | number>) => v as CSSProperties;

/** Estrella de Silkka con un ícono centrado ópticamente. */
export function StarBadge({ children, size = 64 }: { children: ReactNode; size?: number }) {
  return <span className="art-star" style={vars({ "--size": `${size}px` })}>
    <svg viewBox="0 0 100 100" aria-hidden="true"><path d={STAR} /></svg>
    <span>{children}</span>
  </span>;
}

export function BrandArt() {
  return <div className="art-brand" aria-hidden="true">
    <span className="art-halo" />
    <span className="art-orbit">{[0, 1, 2].map((i) => <i key={i} style={vars({ "--i": i })} />)}</span>
    <img className="welcome-symbol" src="/brand/silkka-icon.svg" alt="" />
  </div>;
}

const features: [ComponentType<{ "aria-hidden"?: boolean }>, string][] = [
  [Trophy, "Liga y torneos"], [CalendarDays, "Partidos"], [ClipboardCheck, "Actas"],
  [QrCode, "Credenciales QR"], [Medal, "Rankings"], [Globe, "Portal público"],
];

export function FeaturesArt() {
  return <ul className="welcome-features">{features.map(([Icon, label], i) =>
    <li key={label} style={vars({ "--i": i })}><Icon aria-hidden />{label}</li>)}</ul>;
}

/* Código QR decorativo y determinista: tres marcas de posición y módulos pseudoaleatorios. */
const QR_SIZE = 25;
const finder = (x: number, y: number) => [[0, 0], [QR_SIZE - 7, 0], [0, QR_SIZE - 7]]
  .some(([fx, fy]) => x >= fx! - 1 && x <= fx! + 7 && y >= fy! - 1 && y <= fy! + 7);
const QR_PATH = (() => {
  let d = "";
  for (let y = 0; y < QR_SIZE; y++) for (let x = 0; x < QR_SIZE; x++) {
    if (finder(x, y)) continue;
    const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    if (h - Math.floor(h) > 0.52) d += `M${x} ${y}h1v1h-1z`;
  }
  for (const [fx, fy] of [[0, 0], [QR_SIZE - 7, 0], [0, QR_SIZE - 7]] as const) {
    d += `M${fx} ${fy}h7v7h-7zM${fx + 1} ${fy + 1}v5h5v-5zM${fx + 2} ${fy + 2}h3v3h-3z`;
  }
  return d;
})();

export function PhoneArt() {
  return <div className="welcome-phone" aria-hidden="true">
    <span className="phone-notch" />
    <div className="phone-head"><Avatar name="Liga Norte" /><span><b>Liga Norte</b><small>Jornada 7 · Cancha 2</small></span></div>
    <div className="art-scan">
      <svg viewBox={`-1 -1 ${QR_SIZE + 2} ${QR_SIZE + 2}`} shapeRendering="crispEdges"><path fillRule="evenodd" d={QR_PATH} /></svg>
      <i className="scan-laser" />
      <span className="scan-corners" />
    </div>
    <strong className="scan-ok"><Check aria-hidden /> Credencial activa</strong>
    <div className="welcome-medals"><Medal /><Medal /><Medal /></div>
  </div>;
}

export function ChainArt({ items }: { items: string[] }) {
  return <ol className="welcome-chain" style={vars({ "--n": items.length })}>
    {items.map((item, i) => <li key={item} style={vars({ "--i": i })}>{item}</li>)}
  </ol>;
}

const roles: [ComponentType<{ size?: number; "aria-hidden"?: boolean }>, string, string][] = [
  [Building2, "Organización", "Ajustes y permisos"], [CalendarDays, "Deporte", "Calendario y equipos"], [Wallet, "Finanzas", "Cobros y cuentas"],
];

export function TeamArt() {
  return <div className="art-team" aria-hidden="true">
    <div className="art-team__hub"><StarBadge size={70}><Crown size={24} /></StarBadge><b>Tú</b></div>
    <svg className="art-team__links" viewBox="0 0 300 48" preserveAspectRatio="none" fill="none">
      <path d="M150 0V24H50V48" /><path d="M150 0V48" /><path d="M150 0V24H250V48" />
    </svg>
    <div className="welcome-staff">{roles.map(([Icon, role, task], i) =>
      <div key={role} style={vars({ "--i": i })}><StarBadge size={56}><Icon size={20} /></StarBadge><b>{role}</b><small>{task}</small></div>)}</div>
  </div>;
}

export function RefereeArt() {
  return <div className="welcome-ref" aria-hidden="true">
    <div className="art-signal"><span><WifiOff size={16} /> Sin señal</span><span><Wifi size={16} /> Acta enviada</span></div>
    <Whistle />
    <ChainArt items={["Invitación aceptada", "Acta sin conexión", "Envío y aprobación"]} />
  </div>;
}

/** Tiro, red, destello, «¡GOL!» y marcador que sube de 0 a 3. Un tiro cada 4 s, el ciclo dura 12 s. */
export function GoalLoop() {
  return <div className="art-goal" aria-hidden="true">
    <div className="art-score">
      <Avatar name="Silkka" /><span className="art-roll"><span>0<br />1<br />2<br />3</span></span>
      <i>:</i><span className="art-roll art-roll--still">0</span><Avatar name="Fútbol Club" />
    </div>
    <svg viewBox="0 0 480 270" fill="none">
      <defs>
        <radialGradient id="art-light"><stop stopColor="#8bfb1b" stopOpacity=".85" /><stop offset="1" stopColor="#8bfb1b" stopOpacity="0" /></radialGradient>
        <radialGradient id="art-leather" cx=".32" cy=".25" r=".8"><stop stopColor="#fff" /><stop offset=".7" stopColor="#e8eee4" /><stop offset="1" stopColor="#81938b" /></radialGradient>
        <radialGradient id="art-grass" cx=".5" cy=".55" r=".5"><stop stopColor="#8bfb1b" stopOpacity=".2" /><stop offset="1" stopColor="#8bfb1b" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="240" cy="205" rx="250" ry="80" fill="url(#art-grass)" />
      <path d="M0 160H480M118 160 40 228H440L362 160M200 228Q240 252 280 228" stroke="#b6dda4" strokeOpacity=".45" strokeWidth="2" />
      <circle cx="240" cy="244" r="3" fill="#b6dda4" fillOpacity=".7" />
      <g className="art-net" stroke="#abcfaf" strokeOpacity=".5" strokeWidth="1">
        {Array.from({ length: 19 }, (_, i) => <path key={`v${i}`} d={`M${96 + i * 16} 44L${118 + i * 13.5} 26V146`} />)}
        {Array.from({ length: 10 }, (_, i) => <path key={`h${i}`} d={`M96 ${44 + i * 12}L118 ${26 + i * 12}H362L384 ${44 + i * 12}`} />)}
      </g>
      <path d="M95 160V42H385V160" stroke="#f1fff2" strokeWidth="6" strokeLinejoin="round" />
      <circle className="art-flash" cx="330" cy="78" r="110" fill="url(#art-light)" />
      <ellipse className="art-shadow" cx="240" cy="252" rx="22" ry="5" fill="#000" fillOpacity=".45" />
      <g className="art-ball">
        <g className="art-ball__spin">
          <circle r="19" fill="url(#art-leather)" />
          <g stroke="#14201a" strokeWidth="1" fill="#14201a">
            <path d="M-7 -2 0 -7 7 -2 4 6H-4ZM-6 -17 0 -19 6 -17 0 -14ZM-18 -6 -14 -6 -13 0 -18 5ZM18 -6 14 -6 13 0 18 5ZM-14 12 -9 11 -6 17 -11 15ZM14 12 9 11 6 17 11 15Z" />
            <path d="M0 -14V-7M-7 -2 -14 -6M7 -2 14 -6M4 6 9 11M-4 6 -9 11" />
          </g>
        </g>
      </g>
      <g className="art-sparks">{Array.from({ length: 10 }, (_, i) =>
        <rect key={i} x="-3" y="-8" width="6" height="16" rx="3" fill={i % 3 ? "#8bfb1b" : "#fff"} style={vars({ "--a": `${i * 36}deg` })} />)}</g>
    </svg>
    <strong className="art-gol">¡GOL!</strong>
  </div>;
}

/** Silbatazo inicial: el balón en el centro, ondas y reloj corriendo. */
export function KickoffLoop() {
  return <div className="art-kickoff" aria-hidden="true">
    <div className="art-score art-score--clock"><span>1T</span>
      <span className="art-clock">00:0<span className="art-roll art-roll--sec"><span>{"0123456789".split("").map((d) => <span key={d}>{d}</span>)}</span></span></span>
    </div>
    <svg viewBox="0 0 480 270" fill="none">
      <path d="M20 40H460V250H20ZM240 40V250" stroke="#b6dda4" strokeOpacity=".4" strokeWidth="2" />
      <circle cx="240" cy="145" r="52" stroke="#b6dda4" strokeOpacity=".45" strokeWidth="2" />
      {[0, 1, 2].map((i) => <circle key={i} className="art-ring" cx="240" cy="145" r="52" stroke="#8bfb1b" strokeWidth="2" style={vars({ "--i": i })} />)}
      <g className="art-kick-ball"><circle r="17" fill="#f4f8f2" /><path d="M-6 -2 0 -6 6 -2 3 5H-3Z" fill="#14201a" /></g>
    </svg>
  </div>;
}
