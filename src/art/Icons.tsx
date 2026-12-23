import React from 'react';
const L = '#5B6577';

// 事件插圖徽章（原創 SVG）
export function EventBadge({ id, size = 96 }: { id: string; size?: number }) {
  const bg: Record<string, string> = {
    wrongGate: '#FFE6A7', scanFail: '#F6C6C6', dupSeat: '#D9CBEF', bigBag: '#F7D6B5', seatChange: '#B8E0D2',
    late: '#F6C6C6', passport: '#A8D8EA', wheelchair: '#B8E0D2', lostPass: '#FFE6A7', dutyFree: '#F7D6B5', gateChange: '#FFE6A7', captain: '#A8D8EA',
  };
  const s = { stroke: L, strokeWidth: 3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  let art: React.ReactNode = null;
  switch (id) {
    case 'wrongGate': art = (<g><rect x="30" y="26" width="40" height="26" rx="6" fill="#45556C" {...s} /><text x="50" y="45" textAnchor="middle" fontSize="15" fontWeight="900" fill="#FFE6A7">B7?</text><path d="M50 52 L50 78" {...s} fill="none" /><path d="M36 66 L22 66 M28 60 L22 66 L28 72" {...s} fill="none" /><path d="M64 66 L78 66 M72 60 L78 66 L72 72" {...s} fill="none" /></g>); break;
    case 'scanFail': art = (<g><rect x="30" y="20" width="36" height="58" rx="8" fill="#fff" {...s} /><path d="M38 34 v18 M43 34 v18 M49 34 v18 M53 34 v18 M58 34 v18" stroke={L} strokeWidth="2.5" /><path d="M40 60 L56 46" stroke="#F08A8A" strokeWidth="3" /><circle cx="72" cy="66" r="12" fill="#F08A8A" {...s} /><path d="M67 61 L77 71 M77 61 L67 71" stroke="#fff" strokeWidth="3" strokeLinecap="round" /></g>); break;
    case 'dupSeat': art = (<g><rect x="24" y="30" width="24" height="30" rx="8" fill="#A8D8EA" {...s} /><rect x="52" y="30" width="24" height="30" rx="8" fill="#A8D8EA" {...s} /><rect x="22" y="56" width="56" height="12" rx="5" fill="#8CC6DC" {...s} /><text x="50" y="26" textAnchor="middle" fontSize="14" fontWeight="900" fill="#45556C">12A ×2</text></g>); break;
    case 'bigBag': art = (<g><path d="M42 26 L42 18 L58 18 L58 26" {...s} fill="none" /><rect x="28" y="26" width="44" height="54" rx="9" fill="#F2B38A" {...s} /><path d="M40 32 v42 M50 32 v42 M60 32 v42" stroke="#C98B66" strokeWidth="3" /><path d="M76 22 L84 30 M84 22 L76 30" stroke="#F08A8A" strokeWidth="3.4" strokeLinecap="round" /></g>); break;
    case 'seatChange': art = (<g><rect x="34" y="34" width="32" height="36" rx="9" fill="#A8D8EA" {...s} /><path d="M22 30 Q50 6 78 30" {...s} fill="none" /><path d="M72 22 L78 30 L70 33" {...s} fill="none" /><circle cx="50" cy="50" r="6" fill="#FFE6A7" {...s} /></g>); break;
    case 'late': art = (<g><circle cx="50" cy="52" r="26" fill="#fff" {...s} /><path d="M50 52 L50 36 M50 52 L62 58" {...s} fill="none" /><path d="M30 24 L22 18 M70 24 L78 18" {...s} fill="none" /><path d="M16 50 h8 M14 60 h8" stroke="#F08A8A" strokeWidth="3" strokeLinecap="round" /></g>); break;
    case 'lostPass': art = (<g><rect x="22" y="30" width="56" height="40" rx="8" fill="#FFF" {...s} /><path d="M30 44 h24 M30 56 h16" stroke={L} strokeWidth="3" strokeLinecap="round" /><text x="66" y="62" fontSize="24" fontWeight="900" fill="#F08A8A">?</text></g>); break;
    case 'dutyFree': art = (<g><path d="M36 32 C36 20 64 20 64 32" {...s} fill="none" /><rect x="26" y="32" width="48" height="46" rx="8" fill="#F7D6B5" {...s} /><circle cx="50" cy="54" r="9" fill="#FFF" {...s} /></g>); break;
    case 'passport': art = (<g><rect x="30" y="20" width="40" height="56" rx="6" fill="#45556C" {...s} /><circle cx="50" cy="42" r="10" fill="none" stroke="#FFE6A7" strokeWidth="2.5" /><path d="M40 60 h20" stroke="#FFE6A7" strokeWidth="2.5" /><text x="76" y="30" fontSize="22" fontWeight="900" fill="#F08A8A">?</text></g>); break;
    case 'wheelchair': art = (<g><circle cx="44" cy="62" r="16" fill="none" {...s} /><circle cx="44" cy="62" r="3" fill={L} /><path d="M40 30 L44 46 L64 46 L72 70" {...s} fill="none" /><circle cx="40" cy="24" r="6" fill="#FFE6A7" {...s} /><path d="M66 18 C66 12 76 12 76 18 C76 24 71 26 71 30" stroke="#F08A8A" strokeWidth="3" fill="none" strokeLinecap="round" /></g>); break;
    case 'gateChange': art = (<g><path d="M24 44 L56 30 L56 70 L24 56 Z" fill="#fff" {...s} /><rect x="16" y="42" width="10" height="16" rx="3" fill="#A8D8EA" {...s} /><path d="M64 38 Q72 50 64 62 M70 32 Q82 50 70 68" {...s} fill="none" /></g>); break;
    case 'captain': art = (<g><path d="M22 50 Q22 26 50 24 Q78 26 78 50 Z" fill="#45556C" {...s} /><path d="M16 50 Q50 62 84 50 Q84 58 50 62 Q16 58 16 50 Z" fill="#2F3A4C" {...s} /><path d="M40 36 L50 30 L60 36 L50 42 Z" fill="#FFE6A7" stroke={L} strokeWidth="2" /><path d="M30 74 L70 74" stroke="#FFE6A7" strokeWidth="5" strokeLinecap="round" /></g>); break;
  }
  return (
    <svg viewBox="0 0 100 100" width={size} height={size}>
      <circle cx="50" cy="50" r="47" fill={bg[id] || '#FFE6A7'} stroke={L} strokeWidth="3" />
      {art}
    </svg>
  );
}

export function Star({ on, size = 64 }: { on: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size}>
      <path d="M50 8 L62 36 L92 38 L69 58 L77 88 L50 72 L23 88 L31 58 L8 38 L38 36 Z" fill={on ? '#FFD66B' : '#E8E1D4'} stroke="#5B6577" strokeWidth="5" strokeLinejoin="round" />
      {on && <path d="M38 40 L46 30" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.8" />}
    </svg>
  );
}

export function Coin({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} style={{ verticalAlign: 'middle' }}>
      <circle cx="20" cy="20" r="17" fill="#FFD66B" stroke="#5B6577" strokeWidth="3" />
      <circle cx="20" cy="20" r="11" fill="none" stroke="#E8B85C" strokeWidth="2.5" />
      <path d="M14 22 L20 14 L26 22 L22 22 L22 27 L18 27 L18 22 Z" fill="#E8B85C" />
    </svg>
  );
}

export function UpgradeArt({ id, size = 72 }: { id: string; size?: number }) {
  const s = { stroke: L, strokeWidth: 3, strokeLinejoin: 'round' as const };
  const art: Record<string, React.ReactNode> = {
    scanner: (<g><rect x="22" y="30" width="56" height="42" rx="10" fill="#FFF9F0" {...s} /><rect x="30" y="38" width="40" height="16" rx="4" fill="#B8E0D2" /><rect x="30" y="45" width="40" height="3" fill="#F08A8A" /><circle cx="50" cy="63" r="3.5" fill="#B8E0D2" stroke={L} strokeWidth="1.5" /></g>),
    monitor: (<g><rect x="12" y="28" width="36" height="28" rx="5" fill="#45556C" {...s} /><rect x="52" y="28" width="36" height="28" rx="5" fill="#45556C" {...s} /><rect x="16" y="32" width="28" height="20" rx="3" fill="#A8D8EA" /><rect x="56" y="32" width="28" height="20" rx="3" fill="#B8E0D2" /><path d="M30 56 v12 M70 56 v12 M22 70 h56" {...s} fill="none" /></g>),
    seats: (<g><rect x="20" y="24" width="28" height="30" rx="9" fill="#F6C6C6" {...s} /><rect x="52" y="24" width="28" height="30" rx="9" fill="#F6C6C6" {...s} /><rect x="18" y="50" width="64" height="14" rx="6" fill="#E7A8A8" {...s} /><path d="M30 64 v12 M70 64 v12" {...s} /></g>),
    mic: (<g><rect x="40" y="18" width="20" height="36" rx="10" fill="#A8D8EA" {...s} /><path d="M30 44 Q30 64 50 64 Q70 64 70 44" fill="none" {...s} /><path d="M50 64 v12 M38 78 h24" {...s} fill="none" /></g>),
  };
  return <svg viewBox="0 0 100 100" width={size} height={size}><circle cx="50" cy="50" r="46" fill="#FFF3DC" />{art[id]}</svg>;
}
