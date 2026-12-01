import React, { useId } from 'react';
import type { Look, Expr } from '../types';

// 韓系 Q 版角色（約 2.5 頭身）：大頭、大眼雙高光、柔和腮紅、頭髮漸層＋光圈、衣服陰影
// 所有旅客與地勤共用同一套比例、線條與上色規則，確保看起來來自同一款遊戲
const L = '#4A3F4B';
const SW = 2;

function shade(hex: string, amt = 0.18) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amt > 0 ? v * (1 - amt) : v + (255 - v) * -amt)));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return `rgb(${r},${g},${b})`;
}

type Ids = { hair: string; skin: string; iris: string; blush: string; top: string };

const HEAD = 'M23 60 C23 36 40 23 60 23 C80 23 97 36 97 60 C97 80 82 92 60 92 C38 92 23 80 23 60 Z';

function BackHair({ look, id }: { look: Look; id: Ids }) {
  const p = { fill: `url(#${id.hair})`, stroke: L, strokeWidth: SW, strokeLinejoin: 'round' as const };
  switch (look.hairStyle) {
    case 'bob': return <path d="M20 58 C18 26 40 14 60 14 C80 14 102 26 100 58 L102 90 C96 97 86 95 84 88 L36 88 C34 95 24 97 18 90 Z" {...p} />;
    case 'long': return <path d="M20 58 C18 26 40 14 60 14 C80 14 102 26 100 58 L104 120 C98 128 86 126 84 118 L36 118 C34 126 22 128 16 120 Z" {...p} />;
    case 'pony': return <path d="M88 38 C112 42 118 72 106 96 C101 104 92 101 95 91 C100 74 97 58 86 50 Z" {...p} />;
    case 'bun': return <circle cx={60} cy={15} r={14} {...p} />;
    case 'lowbun': return (<g>
      <circle cx={100} cy={70} r={14} {...p} />
      <path d="M94 62 C98 66 98 72 95 77" stroke={L} strokeWidth={1.4} fill="none" opacity={0.6} />
    </g>);
    default: return null;
  }
}

function frontHairPath(style: Look['hairStyle']) {
  switch (style) {
    case 'spiky': return 'M22 62 C18 40 24 22 35 20 L37 9 L48 18 L56 5 L65 17 L77 8 L80 21 C95 25 102 42 98 62 C92 49 83 43 72 45 C65 39 52 39 46 45 C37 43 28 50 22 62 Z';
    case 'long': case 'bob': return 'M22 64 C18 30 40 16 60 16 C83 16 102 30 98 64 C94 51 88 43 79 40 C72 47 62 49 51 47 C43 51 33 53 27 51 C25 55 23 60 22 64 Z';
    case 'lowbun': return 'M22 64 C18 30 40 15 62 16 C84 17 102 31 98 64 C96 53 91 45 85 41 C74 48 55 47 38 38 C31 45 25 54 22 64 Z';
    case 'bald': return '';
    default: return 'M22 62 C20 28 40 16 60 16 C83 16 100 28 98 62 C92 47 81 41 70 43 C64 37 52 37 46 43 C37 41 29 49 22 62 Z';
  }
}

function FrontHair({ look, id }: { look: Look; id: Ids }) {
  if (look.hairStyle === 'bald') {
    return (<g fill={`url(#${id.hair})`} stroke={L} strokeWidth={SW} strokeLinejoin="round">
      <path d="M23 62 C21 52 23 45 28 43 C30 51 30 58 30 66 Z" /><path d="M97 62 C99 52 97 45 92 43 C90 51 90 58 90 66 Z" />
    </g>);
  }
  const d = frontHairPath(look.hairStyle);
  return (<g>
    {/* 瀏海在額頭的投影 */}
    <path d={d} transform="translate(0 4)" fill={shade(look.skin, 0.16)} opacity={0.55} />
    <path d={d} fill={`url(#${id.hair})`} stroke={L} strokeWidth={SW} strokeLinejoin="round" />
    {/* 動畫風光圈 */}
    <path d="M34 34 Q60 20 86 34" stroke="#fff" strokeOpacity={0.38} strokeWidth={4.5} fill="none" strokeLinecap="round" strokeDasharray="10 5 18 6" />
  </g>);
}

function Eye({ cx, id, small }: { cx: number; id: Ids; small?: boolean }) {
  const ry = small ? 6.5 : 9.6; const rx = 7.6; const cy = small ? 68 : 66;
  return (<g>
    <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#fff" />
    <ellipse cx={cx} cy={cy + 0.6} rx={rx - 0.6} ry={ry - 0.4} fill={`url(#${id.iris})`} />
    <ellipse cx={cx} cy={cy + 1.5} rx={3.4} ry={4.4} fill="#231A22" />
    <circle cx={cx - 2.6} cy={cy - 3.6} r={2.9} fill="#fff" />
    <circle cx={cx + 2.8} cy={cy + 4} r={1.4} fill="#fff" opacity={0.9} />
    {/* 上睫毛 */}
    <path d={`M${cx - rx - 1.5} ${cy - ry + 4} Q${cx} ${cy - ry - 3.5} ${cx + rx + 1.5} ${cy - ry + 3}`} stroke="#2B2129" strokeWidth={3} fill="none" strokeLinecap="round" />
    <path d={`M${cx + (cx < 60 ? -rx - 1 : rx + 1)} ${cy - ry + 4} l${cx < 60 ? -3 : 3} -2.5`} stroke="#2B2129" strokeWidth={2.2} strokeLinecap="round" />
  </g>);
}

function Face({ expr, id }: { expr: Expr; id: Ids }) {
  const happyEye = (cx: number) => <path key={cx} d={`M${cx - 7} 69 Q${cx} 58 ${cx + 7} 69`} stroke="#2B2129" strokeWidth={3.2} fill="none" strokeLinecap="round" />;
  const blush = (op = 1, r = 8) => (<g opacity={op}>
    <ellipse cx={34} cy={78} rx={r} ry={r * 0.62} fill={`url(#${id.blush})`} />
    <ellipse cx={86} cy={78} rx={r} ry={r * 0.62} fill={`url(#${id.blush})`} />
  </g>);
  const openSmile = (<g>
    <path d="M51 77 Q60 89 69 77 Q60 79.5 51 77 Z" fill="#B4434F" stroke="#4A2F35" strokeWidth={1.8} strokeLinejoin="round" />
    <path d="M55 83 Q60 80.5 65 83 Q60 87 55 83 Z" fill="#F28A95" />
  </g>);
  switch (expr) {
    case 'happy':
      return (<g>{happyEye(45)}{happyEye(75)}{blush(1, 9)}{openSmile}</g>);
    case 'thankful':
      return (<g>{happyEye(45)}{happyEye(75)}{blush(1, 10)}{openSmile}
        <path d="M102 30 l3 -8 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 Z" fill="#FFD66B" stroke={L} strokeWidth={1.1} />
        <path d="M12 44 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 Z" fill="#FFB8C8" stroke={L} strokeWidth={1} /></g>);
    case 'confused':
      return (<g><Eye cx={45} id={id} /><Eye cx={75} id={id} />{blush(0.6)}
        <path d="M37 51 L52 54" stroke="#3A2E33" strokeWidth={2.2} strokeLinecap="round" />
        <path d="M68 55 L83 49" stroke="#3A2E33" strokeWidth={2.2} strokeLinecap="round" />
        <path d="M53 81 Q57 77 60 81 Q63 85 67 81" stroke="#4A2F35" strokeWidth={2.2} fill="none" strokeLinecap="round" />
        <text x={100} y={36} fontSize={18} fontWeight={900} fill="#7FA7C9">?</text></g>);
    case 'anxious':
      return (<g><Eye cx={45} id={id} /><Eye cx={75} id={id} />{blush(0.6)}
        <path d="M37 54 L51 50" stroke="#3A2E33" strokeWidth={2.2} strokeLinecap="round" />
        <path d="M69 50 L83 54" stroke="#3A2E33" strokeWidth={2.2} strokeLinecap="round" />
        <ellipse cx={60} cy={82} rx={3.4} ry={4} fill="#B4434F" stroke="#4A2F35" strokeWidth={1.4} />
        <path d="M95 44 C99 51 99 55 95 56 C91 55 91 51 95 44 Z" fill="#BFE6F3" stroke={L} strokeWidth={1.2} /></g>);
    case 'angry':
      return (<g><Eye cx={45} id={id} small /><Eye cx={75} id={id} small />{blush(1, 10)}
        <path d="M36 54 L53 61" stroke="#3A2E33" strokeWidth={3} strokeLinecap="round" />
        <path d="M67 61 L84 54" stroke="#3A2E33" strokeWidth={3} strokeLinecap="round" />
        <path d="M53 84 Q60 78 67 84" stroke="#4A2F35" strokeWidth={2.4} fill="none" strokeLinecap="round" />
        <path d="M94 26 l6 6 M100 26 l-6 6" stroke="#F07C7C" strokeWidth={3} strokeLinecap="round" /></g>);
    default:
      return (<g><Eye cx={45} id={id} /><Eye cx={75} id={id} />{blush(0.85)}
        <path d="M54 80 Q60 85.5 66 80" stroke="#4A2F35" strokeWidth={2.3} fill="#E9858F" strokeLinecap="round" strokeLinejoin="round" /></g>);
  }
}

function Scarf() {
  const dots = [[50, 92, '#F48FA8'], [56, 96, '#FFD66B'], [63, 93, '#7FC8E8'], [69, 96, '#8ED1B2'], [47, 98, '#F28A5B'], [60, 100, '#C9A7EB'], [53, 104, '#F48FA8'], [44, 106, '#7FC8E8'], [49, 111, '#FFD66B']];
  return (<g>
    <path d="M47 88 Q60 101 73 88 L71 98 Q60 106 49 98 Z" fill="#FFFDF8" stroke={L} strokeWidth={1.5} strokeLinejoin="round" />
    <path d="M52 98 L38 114 L46 116 L44 122 L56 104 Z" fill="#FFFDF8" stroke={L} strokeWidth={1.5} strokeLinejoin="round" />
    <path d="M58 99 L66 115 L72 108 Z" fill="#FFFDF8" stroke={L} strokeWidth={1.5} strokeLinejoin="round" />
    {dots.map(([x, y, c], i) => <circle key={i} cx={x as number} cy={y as number} r={2} fill={c as string} />)}
    <circle cx={66} cy={108} r={1.8} fill="#F48FA8" /><circle cx={41} cy={113} r={1.6} fill="#8ED1B2" />
  </g>);
}

function Body({ look, gesture }: { look: Look; gesture?: boolean }) {
  const top = look.top; const sh = shade(top, 0.22);
  const torso = 'M38 94 Q38 89 44 89 L76 89 Q82 89 82 94 L86 134 Q86 141 79 141 L41 141 Q34 141 34 134 Z';
  const isUni = look.outfit === 'uniform';
  return (
    <g>
      {!look.wheelchair && (<g>
        <rect x={44} y={136} width={13} height={20} rx={5} fill={look.bottom} stroke={L} strokeWidth={SW} />
        <rect x={63} y={136} width={13} height={20} rx={5} fill={look.bottom} stroke={L} strokeWidth={SW} />
        <rect x={68} y={137} width={7} height={18} rx={3} fill="#000" opacity={0.1} />
        <path d="M41 157 Q41 151 48 151 L57 151 Q59 151 59 155 L59 159 L41 159 Z" fill="#3E3640" stroke={L} strokeWidth={1.8} strokeLinejoin="round" />
        <path d="M61 155 Q61 151 63 151 L72 151 Q79 151 79 157 L79 159 L61 159 Z" fill="#3E3640" stroke={L} strokeWidth={1.8} strokeLinejoin="round" />
      </g>)}
      {look.outfit === 'dress'
        ? <path d="M40 94 Q40 89 46 89 L74 89 Q80 89 80 94 L90 140 Q90 144 84 144 L36 144 Q30 144 30 140 Z" fill={top} stroke={L} strokeWidth={SW} strokeLinejoin="round" />
        : <path d={torso} fill={top} stroke={L} strokeWidth={SW} strokeLinejoin="round" />}
      {/* 陰影面 */}
      <path d="M68 90 L76 89 Q82 89 82 94 L86 134 Q86 141 79 141 L74 141 Q76 112 68 90 Z" fill="#2B1F2A" opacity={0.12} />
      {/* 左手臂 */}
      <path d="M38 96 Q28 104 30 124 Q31 130 37 129" fill={top} stroke={L} strokeWidth={SW} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={34} cy={128} r={5} fill={look.skin} stroke={L} strokeWidth={1.8} />
      {isUni && <path d="M30 120 Q34 122 38 120" stroke="#D9535F" strokeWidth={2.2} fill="none" />}
      {/* 右手臂：一般 / 招呼手勢 */}
      {gesture ? (<g>
        <path d="M80 95 Q94 100 108 108 Q113 112 109 117 Q96 116 82 112" fill={top} stroke={L} strokeWidth={SW} strokeLinejoin="round" strokeLinecap="round" />
        {isUni && <path d="M104 107 Q101 112 104 117" stroke="#D9535F" strokeWidth={2.2} fill="none" />}
        <path d="M108 109 Q118 104 126 106 Q129 108 125 110 L120 111 Q126 112 124 116 Q116 120 109 117 Z" fill={look.skin} stroke={L} strokeWidth={1.8} strokeLinejoin="round" />
        <path d="M110 108 Q112 103 116 104" stroke={L} strokeWidth={1.6} fill={look.skin} strokeLinecap="round" />
      </g>) : (<g>
        <path d="M82 96 Q92 104 90 124 Q89 130 83 129" fill={top} stroke={L} strokeWidth={SW} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={86} cy={128} r={5} fill={look.skin} stroke={L} strokeWidth={1.8} />
        {isUni && <path d="M82 120 Q86 122 90 120" stroke="#D9535F" strokeWidth={2.2} fill="none" />}
      </g>)}
      {look.outfit === 'suit' && (<g>
        <path d="M52 89 L60 104 L68 89 Z" fill="#fff" stroke={L} strokeWidth={1.6} strokeLinejoin="round" />
        <path d="M58 93 L62 93 L63 110 L60 114 L57 110 Z" fill="#E77B86" stroke={L} strokeWidth={1.3} strokeLinejoin="round" />
        <path d="M52 89 L58 112 M68 89 L62 112" stroke={sh} strokeWidth={2} fill="none" />
      </g>)}
      {isUni && (<g>
        <path d="M50 90 L58 118 M70 90 L62 118" stroke={shade(top, 0.35)} strokeWidth={2} fill="none" />
        <path d="M68 124 L80 124" stroke="#D9535F" strokeWidth={2.2} strokeLinecap="round" />
        <rect x={67} y={104} width={11} height={14} rx={2.5} fill="#FFFDF8" stroke={L} strokeWidth={1.3} />
        <rect x={69} y={107} width={7} height={3} rx={1} fill="#7FC8E8" />
        <circle cx={60} cy={124} r={1.6} fill="#F2D27A" stroke={L} strokeWidth={0.8} />
        <circle cx={60} cy={133} r={1.6} fill="#F2D27A" stroke={L} strokeWidth={0.8} />
        <Scarf />
      </g>)}
      {look.outfit === 'casual' && (<g>
        <path d="M36 112 L84 112" stroke="#fff" strokeOpacity={0.7} strokeWidth={4} />
        <path d="M52 89 Q60 96 68 89" stroke={L} strokeWidth={1.6} fill="none" />
      </g>)}
      {look.outfit === 'hoodie' && (<g>
        <path d="M46 89 Q60 102 74 89" stroke={sh} strokeWidth={4} fill="none" />
        <path d="M55 96 L54 108 M65 96 L66 108" stroke={L} strokeWidth={1.5} strokeLinecap="round" />
        <rect x={46} y={118} width={28} height={12} rx={5} fill="none" stroke={sh} strokeWidth={2} />
      </g>)}
      {look.outfit === 'cardigan' && (<g>
        <path d="M60 89 L60 141" stroke={sh} strokeWidth={2} />
        <circle cx={63} cy={104} r={1.6} fill={L} /><circle cx={63} cy={116} r={1.6} fill={L} /><circle cx={63} cy={128} r={1.6} fill={L} />
      </g>)}
      {look.outfit === 'dress' && <path d="M44 110 Q60 116 76 110" stroke="#fff" strokeOpacity={0.65} strokeWidth={3} fill="none" />}
      {look.bag === 'backpack' && <path d="M44 90 L42 122 M76 90 L78 122" stroke={look.bagColor || '#F6C6C6'} strokeWidth={4} strokeLinecap="round" />}
      {look.bag === 'tote' && (<g>
        <path d="M80 92 Q74 112 82 126" stroke={L} strokeWidth={1.8} fill="none" />
        <rect x={78} y={118} width={20} height={22} rx={4} fill={look.bagColor || '#FFE6A7'} stroke={L} strokeWidth={1.8} />
      </g>)}
    </g>
  );
}

function Accessory({ look }: { look: Look }) {
  switch (look.accessory) {
    case 'glasses':
      return (<g fill="none" stroke={L} strokeWidth={1.8}><circle cx={45} cy={66} r={10} /><circle cx={75} cy={66} r={10} /><path d="M55 65 L65 65" /><path d="M38 60 l4 -2" stroke="#fff" strokeOpacity={0.8} /></g>);
    case 'sunglasses':
      return (<g><path d="M33 59 L57 59 Q57 74 45 74 Q33 74 33 59 Z M63 59 L87 59 Q87 74 75 74 Q63 74 63 59 Z" fill="#3E3640" stroke={L} strokeWidth={1.6} />
        <path d="M57 61 L63 61" stroke={L} strokeWidth={2} /><path d="M38 63 L44 63" stroke="#fff" strokeOpacity={0.6} strokeWidth={2} strokeLinecap="round" /></g>);
    case 'hat':
      return (<g><ellipse cx={60} cy={30} rx={48} ry={10} fill="#FFE6A7" stroke={L} strokeWidth={SW} />
        <path d="M35 30 Q35 6 60 6 Q85 6 85 30 Z" fill="#FFE6A7" stroke={L} strokeWidth={SW} strokeLinejoin="round" />
        <path d="M36 25 Q60 30 84 25" stroke="#F4A3B4" strokeWidth={5} fill="none" /></g>);
    case 'headphones':
      return (<g><path d="M22 58 Q20 12 60 12 Q100 12 98 58" stroke="#7FA7C9" strokeWidth={5} fill="none" strokeLinecap="round" />
        <rect x={14} y={52} width={12} height={20} rx={5} fill="#A8D8EA" stroke={L} strokeWidth={1.8} />
        <rect x={94} y={52} width={12} height={20} rx={5} fill="#A8D8EA" stroke={L} strokeWidth={1.8} /></g>);
    default:
      return null;
  }
}

function SideBag({ look }: { look: Look }) {
  const c = look.bagColor || '#A8D8EA';
  if (look.bag === 'roller') return (
    <g>
      <path d="M100 104 L100 92 L112 92 L112 104" stroke={L} strokeWidth={2} fill="none" strokeLinejoin="round" />
      <rect x={94} y={104} width={24} height={46} rx={5} fill={c} stroke={L} strokeWidth={SW} />
      <rect x={110} y={106} width={6} height={42} rx={3} fill="#000" opacity={0.1} />
      <path d="M100 110 L100 144" stroke="#fff" strokeOpacity={0.5} strokeWidth={2} />
      <circle cx={99} cy={154} r={3.2} fill="#3E3640" /><circle cx={113} cy={154} r={3.2} fill="#3E3640" />
    </g>);
  if (look.bag === 'big') return (
    <g>
      <path d="M98 84 L98 70 L114 70 L114 84" stroke={L} strokeWidth={2} fill="none" strokeLinejoin="round" />
      <rect x={88} y={84} width={36} height={68} rx={7} fill={c} stroke={L} strokeWidth={SW} />
      <rect x={114} y={88} width={8} height={60} rx={4} fill="#000" opacity={0.1} />
      <path d="M96 92 L96 144 M106 92 L106 144" stroke="#fff" strokeOpacity={0.45} strokeWidth={2} />
      <rect x={92} y={100} width={14} height={10} rx={2} fill="#FFF9F0" stroke={L} strokeWidth={1.3} transform="rotate(-8 99 105)" />
      <circle cx={94} cy={156} r={3.5} fill="#3E3640" /><circle cx={118} cy={156} r={3.5} fill="#3E3640" />
    </g>);
  if (look.bag === 'backpack') return <rect x={30} y={92} width={60} height={42} rx={14} fill={look.bagColor || '#F6C6C6'} stroke={L} strokeWidth={SW} />;
  return null;
}

function Wheelchair() {
  return (
    <g>
      <circle cx={52} cy={142} r={20} fill="#FFF9F0" fillOpacity={0.6} stroke={L} strokeWidth={3} />
      <circle cx={52} cy={142} r={14} fill="none" stroke="#9AA6B8" strokeWidth={1.5} />
      <path d="M52 128 L52 156 M38 142 L66 142" stroke="#9AA6B8" strokeWidth={1.5} />
      <circle cx={52} cy={142} r={3} fill={L} />
      <path d="M34 138 L82 138 L88 156" stroke={L} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={88} cy={158} r={4} fill="#3E3640" />
      <path d="M44 138 L86 138 L86 148 L76 152" stroke="#7FA7C9" strokeWidth={6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>);
}

export interface ChibiProps {
  look: Look; expr: Expr; flip?: boolean; staffHat?: boolean; headset?: boolean; gesture?: boolean; className?: string;
  width?: number; style?: React.CSSProperties;
}

export function Chibi({ look, expr, flip, staffHat, headset, gesture, className, width = 120, style }: ChibiProps) {
  const uid = useId().replace(/:/g, '');
  const id: Ids = { hair: `h${uid}`, skin: `s${uid}`, iris: `i${uid}`, blush: `b${uid}`, top: `t${uid}` };
  const bagBehind = look.bag === 'backpack';
  const hairLight = shade(look.hair, -0.28);
  const isBrown = parseInt(look.hair.slice(1, 3), 16) > 0x90;
  return (
    <svg viewBox="0 0 130 170" width={width} height={width * 170 / 130} className={className} style={{ overflow: 'visible', ...style }}>
      <defs>
        <linearGradient id={id.hair} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={hairLight} /><stop offset="0.55" stopColor={look.hair} /><stop offset="1" stopColor={shade(look.hair, 0.15)} /></linearGradient>
        <radialGradient id={id.skin} cx="0.42" cy="0.38" r="0.7"><stop offset="0" stopColor={shade(look.skin, -0.25)} /><stop offset="0.75" stopColor={look.skin} /><stop offset="1" stopColor={shade(look.skin, 0.08)} /></radialGradient>
        <linearGradient id={id.iris} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2B1F24" /><stop offset="0.55" stopColor={isBrown ? '#7A4A32' : '#5A3A2E'} /><stop offset="1" stopColor={isBrown ? '#C48A55' : '#A06A45'} /></linearGradient>
        <radialGradient id={id.blush}><stop offset="0" stopColor="#FF8FA0" stopOpacity="0.75" /><stop offset="1" stopColor="#FF8FA0" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx={62} cy={162} rx={36} ry={6} fill="#4A3F4B" opacity={0.14} />
      <g transform={flip ? 'translate(130 0) scale(-1 1)' : undefined}>
        {bagBehind && <SideBag look={look} />}
        {look.wheelchair && <Wheelchair />}
        <BackHair look={look} id={id} />
        <Body look={look} gesture={gesture} />
        {!bagBehind && <SideBag look={look} />}
        <rect x={53} y={86} width={14} height={7} fill={shade(look.skin, 0.1)} />
        <ellipse cx={23} cy={68} rx={6} ry={8} fill={look.skin} stroke={L} strokeWidth={SW} />
        <ellipse cx={97} cy={68} rx={6} ry={8} fill={look.skin} stroke={L} strokeWidth={SW} />
        <path d={HEAD} fill={`url(#${id.skin})`} stroke={L} strokeWidth={SW} />
        <Face expr={expr} id={id} />
        <FrontHair look={look} id={id} />
        <Accessory look={look} />
        {staffHat && (<g>
          <path d="M33 34 Q33 12 60 11 Q87 12 87 34 Z" fill={look.top} stroke={L} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M40 22 Q50 16 60 15" stroke="#fff" strokeOpacity={0.3} strokeWidth={3} fill="none" strokeLinecap="round" />
          <path d="M29 34 Q60 43 91 34 Q91 41 60 45 Q29 41 29 34 Z" fill={shade(look.top, 0.3)} stroke={L} strokeWidth={1.8} strokeLinejoin="round" />
          <path d="M33 36 Q60 43 87 36" stroke="#D9535F" strokeWidth={1.8} fill="none" />
          <path d="M53 22 L60 18 L67 22 L60 26 Z" fill="#F2D27A" stroke={L} strokeWidth={1.1} />
        </g>)}
        {headset && (<g>
          <path d="M97 68 Q101 84 81 86" stroke={L} strokeWidth={1.8} fill="none" strokeLinecap="round" />
          <circle cx={79} cy={86} r={2.8} fill="#3E3640" />
        </g>)}
      </g>
    </svg>
  );
}

export function KidChibi({ look, expr, width = 70 }: { look: Look; expr: Expr; width?: number }) {
  const k = look.kid!;
  const kidLook: Look = { skin: k.skin, hair: k.hair, hairStyle: 'pony', top: k.top, bottom: '#7FA7C9', outfit: 'dress', bag: 'none', accessory: 'none' };
  return <Chibi look={kidLook} expr={expr === 'angry' ? 'anxious' : expr} width={width} />;
}
