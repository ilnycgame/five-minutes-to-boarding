import React from 'react';

// ===== 繪本風機場場景：柔和漸層光影、粉紫天空、反光地板（全部原創 SVG） =====
const L = '#4A3F4B';

export interface Theme {
  sky: [string, string, string, string]; sun: string; cloudTop: string; cloudBot: string;
  ground: [string, string]; floor: [string, string]; light: string; frame: string; frameHi: string;
  ceil: [string, string]; hills: string; night?: boolean;
}
export const THEMES: Record<string, Theme> = {
  s_day: { sky: ['#6FA6E2', '#A9C8F3', '#E8BEDF', '#FFD9BE'], sun: '#FFF3DA', cloudTop: '#FFFFFF', cloudBot: '#F2C6DC', ground: ['#BDB8D6', '#A39FC2'], floor: ['#F1DFD6', '#D8BDC2'], light: '#FFE2C2', frame: '#3D4560', frameHi: '#6B7598', ceil: ['#363C52', '#555C78'], hills: '#A7BCD6' },
  s_sunset: { sky: ['#5E66B6', '#B08AC8', '#F2A2A8', '#FFCB98'], sun: '#FFE4B5', cloudTop: '#FFEDE4', cloudBot: '#E596AE', ground: ['#B79FBC', '#957FA3'], floor: ['#F2D3C4', '#D3ACAB'], light: '#FFCF9E', frame: '#3B3854', frameHi: '#6E6690', ceil: ['#332F4A', '#5A5274'], hills: '#9E8DB6' },
  s_night: { sky: ['#131A3E', '#283372', '#4C4C94', '#7C6CA4'], sun: '#E6E4FF', cloudTop: '#8C90C4', cloudBot: '#4E5492', ground: ['#4A4E7A', '#383C64'], floor: ['#A7A2C4', '#827C9F'], light: '#C8D1FF', frame: '#202540', frameHi: '#454C74', ceil: ['#1A1E33', '#353B58'], hills: '#3A4274', night: true },
};
export const SKY: Record<string, [string, string, string]> = Object.fromEntries(Object.entries(THEMES).map(([k, t]) => [k, [t.sky[0], t.sky[2], t.sky[3]]]));
const th = (s: string) => THEMES[s] || THEMES.s_day;

// 蓬鬆雲朵（下緣帶粉色）
export function Cloud({ x, y, s = 1, op = 1, gid = 'cloudg' }: { x: number; y: number; s?: number; op?: number; gid?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={op} fill={`url(#${gid})`}>
      <circle cx={22} cy={40} r={18} /><circle cx={44} cy={28} r={24} /><circle cx={72} cy={22} r={28} />
      <circle cx={100} cy={32} r={22} /><circle cx={120} cy={44} r={14} />
      <rect x={6} y={38} width={126} height={20} rx={10} />
    </g>
  );
}
function CloudDef({ t, id = 'cloudg' }: { t: Theme; id?: string }) {
  return (<linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="60">
    <stop offset="0.25" stopColor={t.cloudTop} /><stop offset="1" stopColor={t.cloudBot} />
  </linearGradient>);
}

// 側面客機（停靠空橋）
export function Plane({ w = 520, flip = false, tail = ['#F7B6C2', '#E68AA6'], belly = '#BFD6F5' }: { w?: number; flip?: boolean; tail?: [string, string]; belly?: string; color?: string; accent?: string }) {
  const id = React.useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 520 190" width={w} height={w * 190 / 520} style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id={`f${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="0.6" stopColor="#F1F2FA" /><stop offset="1" stopColor="#C9CDE6" /></linearGradient>
        <linearGradient id={`t${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={tail[0]} /><stop offset="1" stopColor={tail[1]} /></linearGradient>
        <linearGradient id={`w${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F4F5FB" /><stop offset="1" stopColor="#B9BEDB" /></linearGradient>
        <radialGradient id={`e${id}`} cx="0.35" cy="0.35"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#AEB4D6" /></radialGradient>
      </defs>
      <g transform={flip ? 'translate(520 0) scale(-1 1)' : undefined}>
        <path d="M410 92 L456 16 Q464 6 476 10 L480 18 L462 96 Z" fill={`url(#t${id})`} stroke={L} strokeWidth={2} strokeLinejoin="round" />
        <path d="M424 70 L448 30" stroke="#fff" strokeOpacity={0.5} strokeWidth={4} strokeLinecap="round" />
        <path d="M440 98 L505 84 Q514 84 512 93 L470 112 Z" fill={`url(#t${id})`} stroke={L} strokeWidth={2} strokeLinejoin="round" />
        <path d="M40 120 Q8 118 12 98 Q18 76 62 72 L440 70 Q492 72 500 96 Q496 118 440 124 L62 128 Q46 128 40 120 Z" fill={`url(#f${id})`} stroke={L} strokeWidth={2} strokeLinejoin="round" />
        <path d="M30 110 Q140 116 498 102 Q494 114 466 119 L62 127 Q44 127 38 119 Z" fill={belly} opacity={0.75} />
        <path d="M70 78 L440 76" stroke="#fff" strokeWidth={4} opacity={0.9} strokeLinecap="round" />
        <path d="M34 89 Q42 80 62 80 L64 92 L32 96 Z" fill="#2E3655" stroke={L} strokeWidth={1.6} strokeLinejoin="round" />
        <path d="M40 87 L50 84" stroke="#9FD2F0" strokeWidth={2} strokeLinecap="round" />
        {Array.from({ length: 13 }).map((_, i) => (<g key={i}>
          <rect x={110 + i * 24} y={85} width={11} height={13} rx={5.5} fill="#2F3A5E" />
          <rect x={112 + i * 24} y={87} width={4} height={4} rx={2} fill="#A9D9F4" />
        </g>))}
        <rect x={80} y={79} width={19} height={34} rx={6} fill="none" stroke="#8C93B5" strokeWidth={1.6} />
        <path d="M220 112 L300 168 Q306 176 318 172 L330 170 L300 112 Z" fill={`url(#w${id})`} stroke={L} strokeWidth={2} strokeLinejoin="round" />
        <ellipse cx={262} cy={146} rx={30} ry={13} fill={`url(#e${id})`} stroke={L} strokeWidth={1.8} />
        <ellipse cx={236} cy={146} rx={7} ry={10} fill="#2E3655" />
        <path d="M80 128 L80 150 M300 124 L300 150" stroke="#6D6F86" strokeWidth={4} />
        <circle cx={80} cy={156} r={8} fill="#2E3046" /><circle cx={300} cy={156} r={8} fill="#2E3046" /><circle cx={316} cy={156} r={8} fill="#2E3046" />
        <ellipse cx={58} cy={107} rx={9} ry={5} fill="#FF9FB0" opacity={0.5} />
        <text x={178} y={117} fontSize={14} fontWeight={900} fill="#5B5F86" letterSpacing={3}>FLUFFY AIR</text>
      </g>
    </svg>
  );
}

// 正面 3/4 客機（窗外停機坪）
export function PlaneFront({ w = 320, t }: { w?: number; t?: Theme }) {
  const id = React.useId().replace(/:/g, '');
  const shadowTone = t?.night ? '#5A5F94' : '#C3C4E6';
  return (
    <svg viewBox="0 0 400 230" width={w} height={w * 230 / 400} style={{ overflow: 'visible' }}>
      <defs>
        <radialGradient id={`b${id}`} cx="0.38" cy="0.3" r="0.8"><stop offset="0" stopColor="#FFFFFF" /><stop offset="0.6" stopColor="#ECEEF9" /><stop offset="1" stopColor={shadowTone} /></radialGradient>
        <linearGradient id={`w${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor={shadowTone} /></linearGradient>
        <linearGradient id={`t${id}`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#C9CCEA" /></linearGradient>
        <radialGradient id={`e${id}`} cx="0.5" cy="0.5"><stop offset="0" stopColor="#3A4268" /><stop offset="0.7" stopColor="#1F2440" /><stop offset="1" stopColor="#4C5378" /></radialGradient>
        <radialGradient id={`g${id}`}><stop offset="0" stopColor="#000" stopOpacity="0.3" /><stop offset="1" stopColor="#000" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx={200} cy={214} rx={190} ry={14} fill={`url(#g${id})`} />
      <path d="M195 6 L205 6 L214 96 L186 96 Z" fill={`url(#t${id})`} />
      <path d="M198 10 L193 90" stroke="#F7B6C2" strokeWidth={5} strokeLinecap="round" />
      <path d="M146 92 L254 92 L236 101 L164 101 Z" fill={`url(#w${id})`} />
      <path d="M160 122 L12 98 L8 107 L156 142 Z" fill={`url(#w${id})`} />
      <path d="M240 122 L388 98 L392 107 L244 142 Z" fill={`url(#w${id})`} />
      <path d="M12 98 L8 82 L16 82 L20 100 Z M388 98 L392 82 L384 82 L380 100 Z" fill="#F7B6C2" />
      {[110, 290].map((cx) => (<g key={cx}>
        <rect x={cx - 6} y={126} width={12} height={14} fill="#D6D9EE" />
        <circle cx={cx} cy={152} r={25} fill={`url(#w${id})`} />
        <circle cx={cx} cy={153} r={19} fill={`url(#e${id})`} />
        <circle cx={cx} cy={153} r={4} fill="#E6E8F6" />
        <path d={`M${cx - 13} ${145} Q${cx - 8} ${138} ${cx} ${137}`} stroke="#fff" strokeOpacity={0.6} strokeWidth={2.5} fill="none" strokeLinecap="round" />
      </g>))}
      <path d="M200 176 L200 204 M168 168 L166 204 M232 168 L234 204" stroke="#6E7090" strokeWidth={4} />
      <rect x={192} y={198} width={16} height={12} rx={4} fill="#2B2D40" />
      <rect x={156} y={198} width={22} height={13} rx={5} fill="#2B2D40" /><rect x={222} y={198} width={22} height={13} rx={5} fill="#2B2D40" />
      <ellipse cx={200} cy={130} rx={50} ry={48} fill={`url(#b${id})`} />
      <path d="M160 152 Q200 182 240 152 Q232 176 200 178 Q168 176 160 152 Z" fill={shadowTone} opacity={0.6} />
      <path d="M164 114 Q200 98 236 114 L232 124 Q200 112 168 124 Z" fill="#2B3254" />
      <path d="M176 112 L186 108 M196 106 L206 106 M214 108 L224 112" stroke="#9FD2F0" strokeWidth={2.4} strokeLinecap="round" />
      <ellipse cx={184} cy={102} rx={16} ry={7} fill="#fff" opacity={0.7} />
      <ellipse cx={170} cy={140} rx={10} ry={6} fill="#FF9FB0" opacity={0.45} />
      <ellipse cx={230} cy={140} rx={10} ry={6} fill="#FF9FB0" opacity={0.45} />
    </svg>
  );
}

// 機場座椅（藍色軟墊）
export function Seats({ n = 4 }: { n?: number }) {
  const id = React.useId().replace(/:/g, '');
  return (
    <svg viewBox={`0 0 ${n * 54 + 10} 84`} width={n * 54 + 10} height={84} style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7E9BE0" /><stop offset="1" stopColor="#4A62B0" /></linearGradient>
        <linearGradient id={`c${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6C88D4" /><stop offset="1" stopColor="#3D5299" /></linearGradient>
        <linearGradient id={`m${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#B9BDD3" /><stop offset="1" stopColor="#7C8099" /></linearGradient>
      </defs>
      <ellipse cx={(n * 54 + 10) / 2} cy={80} rx={n * 28} ry={5} fill="#3A2F45" opacity={0.18} />
      <rect x={2} y={58} width={n * 54 + 6} height={7} rx={3.5} fill={`url(#m${id})`} />
      {Array.from({ length: n }).map((_, i) => (
        <g key={i} transform={`translate(${6 + i * 54} 0)`}>
          <rect x={0} y={4} width={48} height={42} rx={13} fill={`url(#s${id})`} />
          <path d="M8 10 Q24 6 40 10" stroke="#fff" strokeOpacity={0.35} strokeWidth={3} fill="none" strokeLinecap="round" />
          <rect x={-1} y={38} width={50} height={18} rx={8} fill={`url(#c${id})`} />
          <rect x={4} y={40} width={40} height={4} rx={2} fill="#fff" opacity={0.25} />
          <rect x={20} y={64} width={7} height={14} fill="#8A8EA6" />
          <rect x={46} y={28} width={6} height={28} rx={3} fill={`url(#m${id})`} />
        </g>
      ))}
    </svg>
  );
}

function Suitcases() {
  return (
    <svg viewBox="0 0 110 100" width={110} height={100} style={{ overflow: 'visible' }}>
      <ellipse cx={55} cy={96} rx={52} ry={5} fill="#3A2F45" opacity={0.18} />
      <rect x={8} y={44} width={44} height={50} rx={7} fill="#F2A27A" /><rect x={40} y={46} width={10} height={46} rx={4} fill="#000" opacity={0.08} />
      <path d="M14 50 V90" stroke="#fff" strokeOpacity={0.45} strokeWidth={3} />
      <rect x={56} y={30} width={40} height={64} rx={7} fill="#C59ADB" /><rect x={86} y={32} width={8} height={60} rx={4} fill="#000" opacity={0.1} />
      <path d="M70 30 V18 H84 V30" stroke="#7F6890" strokeWidth={3} fill="none" />
      <rect x={14} y={22} width={34} height={22} rx={6} fill="#F598B6" /><path d="M24 22 V14 H38 V22" stroke="#B5667E" strokeWidth={3} fill="none" />
      <rect x={60} y={56} width={14} height={10} rx={2} fill="#FFF7E8" transform="rotate(-6 67 61)" />
    </svg>
  );
}

function Monstera({ w = 90 }: { w?: number }) {
  return (
    <svg viewBox="0 0 90 150" width={w} height={w * 150 / 90} style={{ overflow: 'visible' }}>
      <defs><linearGradient id="leafg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8FD1A6" /><stop offset="1" stopColor="#3E8C6E" /></linearGradient>
        <linearGradient id="potg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#F7E8DA" /><stop offset="1" stopColor="#D4B8A8" /></linearGradient></defs>
      <path d="M44 100 Q20 84 6 60 Q30 58 46 92 Z" fill="url(#leafg)" />
      <path d="M46 96 Q30 50 40 18 Q58 46 50 96 Z" fill="url(#leafg)" />
      <path d="M48 98 Q66 60 88 50 Q84 84 52 100 Z" fill="url(#leafg)" />
      <path d="M46 100 Q56 72 76 30 Q82 56 54 100 Z" fill="url(#leafg)" opacity={0.85} />
      <path d="M44 96 Q38 60 40 24 M50 98 Q66 70 84 54" stroke="#2F6E55" strokeWidth={1.4} fill="none" opacity={0.6} />
      <path d="M22 98 L68 98 L62 148 L28 148 Z" fill="url(#potg)" />
      <rect x={18} y={94} width={54} height={9} rx={4} fill="#EBD9C8" />
    </svg>
  );
}

// 共用：窗外背景（天空、遠景、停機坪）
function OutsideLayer({ t, W, horizon, groundBottom }: { t: Theme; W: number; horizon: number; groundBottom: number }) {
  return (<g>
    <rect x={0} y={0} width={W} height={groundBottom} fill="url(#skyg)" />
    <circle cx={W * 0.8} cy={horizon - 30} r={W * 0.22} fill="url(#sung)" />
    {t.night && Array.from({ length: 40 }).map((_, i) => <circle key={i} cx={(i * 157) % W} cy={(i * 47) % (horizon - 60) + 10} r={i % 4 === 0 ? 1.8 : 1} fill="#fff" opacity={0.85} />)}
    {t.night && <circle cx={W * 0.16} cy={horizon * 0.3} r={18} fill="#FFF6D8" opacity={0.95} />}
    <path d={`M0 ${horizon} Q${W * 0.1} ${horizon - 22} ${W * 0.2} ${horizon - 8} Q${W * 0.32} ${horizon - 30} ${W * 0.46} ${horizon - 10} Q${W * 0.6} ${horizon - 26} ${W * 0.75} ${horizon - 6} Q${W * 0.88} ${horizon - 20} ${W} ${horizon - 4} L${W} ${horizon + 4} L0 ${horizon + 4} Z`} fill={t.hills} opacity={0.75} />
    <g fill={t.hills} opacity={0.9}>
      <rect x={W * 0.56} y={horizon - 28} width={36} height={30} rx={3} /><rect x={W * 0.6} y={horizon - 42} width={18} height={44} rx={2} />
      <rect x={W * 0.64} y={horizon - 20} width={60} height={22} rx={3} />
    </g>
    <rect x={0} y={horizon} width={W} height={groundBottom - horizon} fill="url(#groundg)" />
    <path d={`M0 ${horizon + (groundBottom - horizon) * 0.45} L${W} ${horizon + (groundBottom - horizon) * 0.45}`} stroke="#fff" strokeOpacity={0.55} strokeWidth={2.5} strokeDasharray="38 26" />
    <rect x={0} y={horizon} width={W} height={6} fill={t.light} opacity={0.35} />
  </g>);
}

function SharedDefs({ t, floorTop, H }: { t: Theme; floorTop: number; H: number }) {
  return (<defs>
    <linearGradient id="skyg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor={t.sky[0]} /><stop offset="0.45" stopColor={t.sky[1]} /><stop offset="0.78" stopColor={t.sky[2]} /><stop offset="1" stopColor={t.sky[3]} />
    </linearGradient>
    <radialGradient id="sung"><stop offset="0" stopColor={t.sun} stopOpacity="0.95" /><stop offset="0.35" stopColor={t.sun} stopOpacity="0.4" /><stop offset="1" stopColor={t.sun} stopOpacity="0" /></radialGradient>
    <linearGradient id="groundg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={t.ground[0]} /><stop offset="1" stopColor={t.ground[1]} /></linearGradient>
    <linearGradient id="floorg" gradientUnits="userSpaceOnUse" x1="0" y1={floorTop} x2="0" y2={H}><stop offset="0" stopColor={t.floor[0]} /><stop offset="1" stopColor={t.floor[1]} /></linearGradient>
    <linearGradient id="reflg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={t.sky[2]} stopOpacity="0.55" /><stop offset="1" stopColor={t.sky[1]} stopOpacity="0" /></linearGradient>
    <linearGradient id="lightg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={t.light} stopOpacity="0.75" /><stop offset="1" stopColor={t.light} stopOpacity="0.1" /></linearGradient>
    <linearGradient id="ceilg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={t.ceil[0]} /><stop offset="1" stopColor={t.ceil[1]} /></linearGradient>
    <linearGradient id="mullg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={t.frameHi} /><stop offset="0.4" stopColor={t.frame} /><stop offset="1" stopColor={t.frame} /></linearGradient>
    <CloudDef t={t} />
  </defs>);
}

// 共用：窗框、天花板、地板（前景玻璃層）
function InteriorFront({ t, W, H, ceilH, floorTop, cols, transoms }: { t: Theme; W: number; H: number; ceilH: number; floorTop: number; cols: number; transoms: number[] }) {
  const step = W / cols;
  const xs = Array.from({ length: cols + 1 }, (_, i) => i * step);
  return (<g>
    {/* 天花板 */}
    <rect x={0} y={0} width={W} height={ceilH} fill="url(#ceilg)" />
    {Array.from({ length: 7 }).map((_, i) => <rect key={i} x={60 + i * (W - 120) / 6 - 50} y={ceilH * 0.35} width={100} height={ceilH * 0.25} rx={4} fill="#FFF6E2" opacity={t.night ? 0.95 : 0.7} />)}
    <rect x={0} y={ceilH - 6} width={W} height={6} fill={t.frame} />
    {/* 玻璃反光 */}
    {xs.slice(0, -1).map((x, i) => <path key={i} d={`M${x + step * 0.55} ${ceilH} L${x + step * 0.75} ${ceilH} L${x + step * 0.35} ${floorTop} L${x + step * 0.15} ${floorTop} Z`} fill="#fff" opacity={0.07} />)}
    {/* 橫向窗框 */}
    {transoms.map((y) => <rect key={y} x={0} y={y - 3} width={W} height={6} fill={t.frame} />)}
    {/* 直向窗框 */}
    {xs.map((x) => <rect key={x} x={x - 6} y={ceilH} width={12} height={floorTop - ceilH} fill="url(#mullg)" />)}
    {/* 窗台 */}
    <rect x={0} y={floorTop - 12} width={W} height={12} fill={t.frame} />
    <rect x={0} y={floorTop - 12} width={W} height={3} fill={t.frameHi} />
    {/* 地板 */}
    <rect x={0} y={floorTop} width={W} height={H - floorTop} fill="url(#floorg)" />
    {xs.slice(0, -1).map((x, i) => <rect key={i} x={x + 8} y={floorTop} width={step - 16} height={(H - floorTop) * 0.7} fill="url(#reflg)" />)}
    {xs.slice(0, -1).map((x, i) => <path key={i} d={`M${x + 14} ${floorTop} L${x + step - 14} ${floorTop} L${x + step - 14 - (H - floorTop) * 0.9} ${H} L${x + 14 - (H - floorTop) * 0.9} ${H} Z`} fill="url(#lightg)" opacity={0.55} />)}
    {[0.32, 0.62].map((f) => <path key={f} d={`M0 ${floorTop + (H - floorTop) * f} L${W} ${floorTop + (H - floorTop) * f}`} stroke="#fff" strokeOpacity={0.25} strokeWidth={2} />)}
    {Array.from({ length: Math.ceil(W / 110) + 2 }).map((_, i) => <path key={i} d={`M${i * 110} ${floorTop} L${i * 124 - 120} ${H}`} stroke="#fff" strokeOpacity={0.18} strokeWidth={2} />)}
  </g>);
}

export function GateBackground({ scene, gate, flightNo, city, cityEn, groupText, timeText, boardingOpen }: {
  scene: string; gate: string; flightNo: string; city: string; cityEn: string; groupText: string; timeText: string; boardingOpen: boolean;
}) {
  const t = th(scene);
  const W = 1280, H = 400, CEIL = 24, FLOOR = 266, HORIZON = 206;
  return (
    <div className="scene-bg">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" preserveAspectRatio="none" className="abs">
        <SharedDefs t={t} floorTop={FLOOR} H={H} />
        <OutsideLayer t={t} W={W} horizon={HORIZON} groundBottom={FLOOR} />
      </svg>
      <div className="clouds abs">
        <svg viewBox="0 0 1280 200" width="100%" height="100%" preserveAspectRatio="none">
          <defs><CloudDef t={t} id="cloudg2" /></defs>
          <g className="cloud-a"><Cloud gid="cloudg2" x={120} y={40} s={1.2} op={t.night ? 0.35 : 1} /><Cloud gid="cloudg2" x={760} y={70} s={0.9} op={t.night ? 0.3 : 0.95} /></g>
          <g className="cloud-b"><Cloud gid="cloudg2" x={420} y={24} s={0.75} op={t.night ? 0.3 : 0.9} /><Cloud gid="cloudg2" x={1040} y={56} s={1.1} op={t.night ? 0.32 : 0.95} /></g>
        </svg>
      </div>
      <div className="taxi-plane"><Plane w={150} flip tail={['#BDE5D4', '#7CC4A8']} /></div>
      <div className="front-plane"><PlaneFront w={250} t={t} /></div>
      <div className="gate-plane"><Plane w={470} /></div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" preserveAspectRatio="none" className="abs">
        <InteriorFront t={t} W={W} H={H} ceilH={CEIL} floorTop={FLOOR} cols={6} transoms={[100]} />
        {/* 空橋入口 */}
        <g>
          <rect x={0} y={CEIL} width={126} height={FLOOR - CEIL + 110} fill={t.frame} />
          <rect x={14} y={128} width={96} height={FLOOR - 128 + 100} rx={10} fill={boardingOpen ? '#FFF2DC' : '#7C809C'} />
          <rect x={14} y={128} width={96} height={FLOOR - 128 + 100} rx={10} fill="url(#lightg)" opacity={boardingOpen ? 0.9 : 0} />
          <path d="M62 128 L62 366" stroke={t.frame} strokeWidth={3} opacity={boardingOpen ? 0.2 : 0.8} />
          <rect x={20} y={96} width={86} height={26} rx={13} fill="#FFE6A7" />
          <text x={63} y={115} textAnchor="middle" fontSize={16} fontWeight={900} fill="#3D4560">← 登機</text>
        </g>
      </svg>
      {/* 空橋 */}
      <div className="jetbridge">
        <svg viewBox="0 0 220 70" width="220" height="70"><defs><linearGradient id="jbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F4F4FA" /><stop offset="1" stopColor="#B8BCD6" /></linearGradient></defs>
          <path d="M0 10 L200 18 L210 60 L0 60 Z" fill="url(#jbg)" stroke={L} strokeWidth="1.6" strokeLinejoin="round" />
          {[30, 70, 110, 150].map((x) => <rect key={x} x={x} y={26} width={22} height={13} rx={4} fill="#2F3A5E" />)}
          <rect x="196" y="16" width="16" height="44" rx="4" fill="#8E92AE" /></svg>
      </div>
      <div className="gate-sign">
        <div className="gate-sign-num">{gate}</div>
        <div className="gate-sign-txt">登機門 GATE</div>
      </div>
      <div className="fids">
        <div className="fids-head"><span>{flightNo}</span><span className="fids-blink">{boardingOpen ? '登機中 BOARDING' : '已關閉 CLOSED'}</span></div>
        <div className="fids-city">{city} <small>{cityEn}</small></div>
        <div className="fids-row"><span>{groupText}</span><span>{timeText}</span></div>
      </div>
      <div className="seats-row" style={{ left: 866, top: 194 }}><Seats n={6} /></div>
      <div className="abs-item" style={{ left: 128, top: 278 }}><Suitcases /></div>
      <div className="abs-item" style={{ left: 1196, top: 214 }}><Monstera w={96} /></div>
    </div>
  );
}

// 前景：登機櫃檯（白色亮面，蓋住地勤下半身）
export function Counter({ scanning, scanOk, gate }: { scanning: boolean; scanOk: boolean | null; gate: string }) {
  return (
    <svg viewBox="0 0 300 150" width="300" height="150" style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id="ctop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#E6E3EE" /></linearGradient>
        <linearGradient id="cfront" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#FFFFFF" /><stop offset="0.7" stopColor="#F1EEF5" /><stop offset="1" stopColor="#D6D1E2" /></linearGradient>
        <linearGradient id="cscreen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9FD8F2" /><stop offset="1" stopColor="#5E8FD0" /></linearGradient>
      </defs>
      <g transform="translate(40 0)">
        <rect x="0" y="0" width="70" height="48" rx="6" fill="#2A2F45" />
        <rect x="5" y="5" width="60" height="38" rx="3" fill="url(#cscreen)" />
        <rect x="10" y="11" width="30" height="4" rx="2" fill="#fff" /><rect x="10" y="19" width="42" height="4" rx="2" fill="#fff" opacity="0.7" /><rect x="10" y="27" width="22" height="4" rx="2" fill="#B8F0D8" />
        <rect x="30" y="48" width="10" height="14" fill="#8E92AE" />
      </g>
      <g transform="translate(205 20)">
        <rect x="0" y="0" width="54" height="42" rx="10" fill="#FFFFFF" stroke="#C9C4D8" strokeWidth="2" />
        <rect x="8" y="8" width="38" height="18" rx="5" fill={scanOk === true ? '#9EE2C4' : scanOk === false ? '#F7A9B4' : '#2A2F45'} className={scanning ? 'scanner-glow' : ''} />
        {scanning && <rect className="scan-beam" x="8" y="15" width="38" height="3" fill="#FF6F86" />}
        <circle cx="27" cy="34" r="3" fill={scanOk === false ? '#F07C8C' : '#7ED4B0'} />
      </g>
      <ellipse cx="150" cy="148" rx="150" ry="8" fill="#3A2F45" opacity="0.15" />
      <path d="M0 64 Q0 60 6 60 L294 60 Q300 60 300 64 L300 74 L0 74 Z" fill="url(#ctop)" />
      <rect x="0" y="60" width="300" height="3" rx="1.5" fill="#fff" />
      <path d="M8 74 L292 74 L292 146 Q292 150 286 150 L14 150 Q8 150 8 146 Z" fill="url(#cfront)" />
      <rect x="8" y="74" width="284" height="8" fill="#000" opacity="0.06" />
      <rect x="8" y="128" width="284" height="8" fill="#3D4560" />
      <rect x="8" y="128" width="284" height="2" fill="#F48FA8" />
      <g transform="translate(118 90)">
        <path d="M6 22 Q0 22 0 16 Q0 10 7 10 Q9 2 18 3 Q26 0 30 8 Q38 7 38 15 Q38 22 31 22 Z" fill="#A9D3F2" />
        <path d="M10 15 L30 10" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      <text x="150" y="124" textAnchor="middle" fontSize="13" fontWeight="900" fill="#5B5F86" letterSpacing="2">{gate} · FLUFFY AIR</text>
    </svg>
  );
}

// 首頁大型插畫：落地窗候機室
export function HeroScene({ scene = 's_day' }: { scene?: string }) {
  const t = th(scene);
  const W = 1280, H = 720, CEIL = 46, FLOOR = 486, HORIZON = 386;
  return (
    <div className="hero abs">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" preserveAspectRatio="none" className="abs">
        <SharedDefs t={t} floorTop={FLOOR} H={H} />
        <OutsideLayer t={t} W={W} horizon={HORIZON} groundBottom={FLOOR} />
      </svg>
      <div className="hero-clouds abs">
        <svg viewBox="0 0 1280 360" width="100%" height="100%" preserveAspectRatio="none">
          <defs><CloudDef t={t} id="cloudg3" /></defs>
          <g className="cloud-a"><Cloud gid="cloudg3" x={60} y={110} s={1.8} /><Cloud gid="cloudg3" x={700} y={170} s={1.3} op={0.95} /></g>
          <g className="cloud-b"><Cloud gid="cloudg3" x={380} y={70} s={1.1} op={0.9} /><Cloud gid="cloudg3" x={980} y={210} s={1.5} op={0.95} /></g>
        </svg>
      </div>
      <div className="hero-plane"><Plane w={300} tail={['#BDE5D4', '#7CC4A8']} /></div>
      <div className="hero-front"><PlaneFront w={470} t={t} /></div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" preserveAspectRatio="none" className="abs">
        <InteriorFront t={t} W={W} H={H} ceilH={CEIL} floorTop={FLOOR} cols={5} transoms={[150, 300]} />
        <rect x={0} y={H - 60} width={W} height={60} fill="#3A2F45" opacity={0.08} />
      </svg>
      <div className="abs-item" style={{ left: 30, top: 410 }}><Seats n={5} /></div>
      <div className="abs-item hero-fids">
        <div className="fids mini"><div className="fids-head"><span>FM 102</span><span className="fids-blink">BOARDING</span></div><div className="fids-city">東京 <small>TOKYO</small></div></div>
        <div className="fids-pole" />
      </div>
      <div className="abs-item" style={{ left: 770, top: 520 }}><Suitcases /></div>
      <div className="abs-item" style={{ left: -24, top: 300 }}><Monstera w={150} /></div>
    </div>
  );
}
