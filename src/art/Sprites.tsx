import React from 'react';
import { ART, type ArtKey } from '../art';
import type { Expr } from '../types';
import { ACCESSORY_ANCHORS, rankAccessoryOf, uniformStyleOf, type UniformStyle } from '../uniforms';

export const brokenAssets = new Set<string>();
function reportBroken(k: string) { brokenAssets.add(k); try { console.warn('[登機前五分鐘] 素材載入失敗：', k); } catch { /* */ } }

export function Img({ k, className, style, alt = '' }: { k: ArtKey; className?: string; style?: React.CSSProperties; alt?: string }) {
  // 素材載入失敗時：隱藏破圖示並記錄，不以其他圖形替代（避免破壞美術一致性）
  const [broken, setBroken] = React.useState(false);
  return <img src={ART[k]} className={className} style={broken ? { ...style, visibility: 'hidden' } : style} alt={alt} draggable={false}
    onError={() => { if (!broken) { setBroken(true); reportBroken(k); } }} />;
}

// ===== 地勤動作與表情（V5/V6 基準素材 ＋ Issue #60 三套剪裁新款式）=====
export type StaffMood = 'happy' | 'focus' | 'confused' | 'nervous' | 'surprised' | 'thankful' | 'success' | 'scan' | 'guide';
export type StaffPose = 'welcome' | 'scan' | 'computer' | 'guide';
export const MOOD_MARK: Record<StaffMood, ArtKey | null> = {
  happy: null, focus: null, scan: null, guide: null, confused: 'e_question', nervous: 'e_sweat2', surprised: 'e_excl', thankful: 'e_heart', success: 'p_star',
};
const MOOD_POSE: Record<StaffMood, StaffPose> = {
  happy: 'welcome', thankful: 'welcome', focus: 'scan', scan: 'scan', confused: 'computer', nervous: 'computer', surprised: 'computer', success: 'guide', guide: 'guide',
};
const POSE_ART: Record<UniformStyle, Record<'f' | 'm', Record<StaffPose, ArtKey>>> = {
  default: {
    f: { welcome: 'v5_staff_female_welcome', scan: 'v5_staff_female_scan', computer: 'v5_staff_female_computer', guide: 'v5_staff_female_guide' },
    m: { welcome: 'v5_staff_male_welcome', scan: 'v5_staff_male_check', computer: 'v6_staff_male_computer', guide: 'v5_staff_male_welcome' },
  },
  summer: {
    f: { welcome: 'uni_f_summer_welcome', scan: 'uni_f_summer_scan', computer: 'uni_f_summer_computer', guide: 'uni_f_summer_guide' },
    m: { welcome: 'uni_m_summer_welcome', scan: 'uni_m_summer_check', computer: 'uni_m_summer_computer', guide: 'uni_m_summer_welcome' },
  },
  longhaul: {
    f: { welcome: 'uni_f_longhaul_welcome', scan: 'uni_f_longhaul_scan', computer: 'uni_f_longhaul_computer', guide: 'uni_f_longhaul_guide' },
    m: { welcome: 'uni_m_longhaul_welcome', scan: 'uni_m_longhaul_check', computer: 'uni_m_longhaul_computer', guide: 'uni_m_longhaul_welcome' },
  },
  vintage: {
    f: { welcome: 'uni_f_vintage_welcome', scan: 'uni_f_vintage_scan', computer: 'uni_f_vintage_computer', guide: 'uni_f_vintage_guide' },
    m: { welcome: 'uni_m_vintage_welcome', scan: 'uni_m_vintage_check', computer: 'uni_m_vintage_computer', guide: 'uni_m_vintage_welcome' },
  },
};

/** 取得地勤立繪 key；未傳 uniform 時維持預設制服（學長姐／同事固定使用預設制服） */
export const staffKey = (g: 'f' | 'm' | undefined, pose: StaffPose = 'welcome', uniform?: string): ArtKey => {
  const style: UniformStyle = uniform === 'default' || uniform === 'summer' || uniform === 'longhaul' || uniform === 'vintage'
    ? uniform
    : uniformStyleOf(uniform);
  return POSE_ART[style][g === 'm' ? 'm' : 'f'][pose];
};

// ===== 5 階升職配件疊加（Issue #60：韓系深棕描邊，換裝仍保留）=====
const LINE = '#3E2E2B';
function RankAccessoryOverlay({ style, g, pose, rank }: { style: UniformStyle; g: 'f' | 'm'; pose: StaffPose; rank: number }) {
  const acc = rankAccessoryOf(rank);
  if (acc.tier === 0) return null;
  const a = ACCESSORY_ANCHORS[style][g][pose];
  const ns = a.neck.s ?? 1;
  const scarfFill = acc.scarfColor === 'gold' ? '#F5C14A' : '#5FD0AC';
  const scarfHi = acc.scarfColor === 'gold' ? '#FFE89B' : '#B2F2DD';
  const scarfDark = acc.scarfColor === 'gold' ? '#C7891F' : '#33997A';

  const renderEpaulet = (side: { x: number; y: number; rot: number; s?: number }, key: string) => {
    const es = side.s ?? 1;
    const isGold = acc.epaulet === 'gold2';
    const board = isGold ? '#3C4766' : '#455470';
    const bar = isGold ? '#F8CB56' : '#E7F0FA';
    const barHi = isGold ? '#FFF1B3' : '#FFFFFF';
    return (
      <g key={key} transform={`translate(${side.x} ${side.y}) rotate(${side.rot}) scale(${es})`}>
        <rect x="-11" y="-5" width="22" height="10" rx="3.2" fill={board} stroke={LINE} strokeWidth="2.1" />
        {isGold ? (
          <>
            <rect x="-7.5" y="-3.2" width="15" height="2.4" rx="1" fill={bar} />
            <rect x="-7.5" y="0.9" width="15" height="2.4" rx="1" fill={bar} />
            <line x1="-6" y1="-2.3" x2="6" y2="-2.3" stroke={barHi} strokeWidth="0.9" strokeLinecap="round" />
          </>
        ) : (
          <>
            <rect x="-7.5" y="-1.5" width="15" height="3.2" rx="1.2" fill={bar} />
            <line x1="-6" y1="-0.3" x2="6" y2="-0.3" stroke={barHi} strokeWidth="1" strokeLinecap="round" />
          </>
        )}
      </g>
    );
  };

  return (
    <svg
      className="staff-acc"
      viewBox={`0 0 ${a.w} ${a.h}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      data-acc-tier={acc.tier}
    >
      {/* 1. 肩章（Tier 3 銀色一槓／Tier 4 金色兩槓） */}
      {acc.epaulet && (
        <g data-acc="epaulet">
          {renderEpaulet(a.ls, 'ls')}
          {renderEpaulet(a.rs, 'rs')}
        </g>
      )}

      {/* 2. 領巾（女）或領帶（男）（Tier 2–3 薄荷綠／Tier 4 金色） */}
      {acc.scarfColor && (
        <g data-acc="scarf" transform={`translate(${a.neck.x} ${a.neck.y}) scale(${ns})`}>
          {g === 'f' ? (
            <>
              {/* 女地勤折疊航空領巾 */}
              <path d="M-16 -4 Q-4 -9 14 -3 Q18 1 13 6 Q0 2 -14 5 Q-19 1 -16 -4 Z" fill={scarfFill} stroke={LINE} strokeWidth="2.2" strokeLinejoin="round" />
              <path d="M-7 2 L-13 18 Q-8 21 -3 17 L1 4 Z" fill={scarfDark} stroke={LINE} strokeWidth="2.1" strokeLinejoin="round" />
              <path d="M1 2 L9 17 Q14 19 16 14 L8 1 Z" fill={scarfFill} stroke={LINE} strokeWidth="2.1" strokeLinejoin="round" />
              <ellipse cx="-2" cy="1" rx="6.2" ry="4.6" fill={scarfHi} stroke={LINE} strokeWidth="2.1" />
              <path d="M-4 -0.5 Q-1 -2 2 0" stroke="#fff" strokeWidth="1.2" fill="none" strokeLinecap="round" opacity="0.75" />
            </>
          ) : (
            <>
              {/* 男地勤俐落航空領帶 */}
              <path d="M-5.5 -2 L5.5 -2 L4 5 L-4 5 Z" fill={scarfHi} stroke={LINE} strokeWidth="2.1" strokeLinejoin="round" />
              <path d="M-3.8 4.5 L3.8 4.5 L6.2 29 L0 36 L-6.2 29 Z" fill={scarfFill} stroke={LINE} strokeWidth="2.1" strokeLinejoin="round" />
              <path d="M-1.5 9 L-3 26" stroke={scarfHi} strokeWidth="1.6" strokeLinecap="round" opacity="0.8" />
              <path d="M1.5 11 L3 25" stroke={scarfDark} strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
            </>
          )}
        </g>
      )}

      {/* 3. 名牌銀色細邊（Tier 1+ 皆保留） */}
      {acc.nameplateSilver && (
        <g data-acc="nameplate">
          <rect
            x={a.badge.x - a.badge.w / 2}
            y={a.badge.y - a.badge.h / 2}
            width={a.badge.w}
            height={a.badge.h}
            rx="3.2"
            fill="none"
            stroke={acc.tier === 4 ? '#E6B84C' : '#C9D8E8'}
            strokeWidth="3.2"
          />
          <rect
            x={a.badge.x - a.badge.w / 2}
            y={a.badge.y - a.badge.h / 2}
            width={a.badge.w}
            height={a.badge.h}
            rx="3.2"
            fill="none"
            stroke={acc.tier === 4 ? '#FFF2BD' : '#F4F8FD'}
            strokeWidth="1.3"
          />
          <circle
            cx={a.badge.x + a.badge.w / 2 - 1}
            cy={a.badge.y - a.badge.h / 2 + 1}
            r="2.1"
            fill="#FFFFFF"
            stroke={acc.tier === 4 ? '#C7891F' : '#7B93AF'}
            strokeWidth="1"
          />
        </g>
      )}
    </svg>
  );
}

export function StaffImg({ g, mood, pose, uniform, rank, className, style }: {
  g: 'f' | 'm' | undefined;
  mood?: StaffMood;
  pose?: StaffPose;
  uniform?: string;
  rank?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  const gender: 'f' | 'm' = g === 'm' ? 'm' : 'f';
  const actualPose: StaffPose = pose || (mood ? MOOD_POSE[mood] : 'welcome');
  const uniStyle: UniformStyle = uniform === 'default' || uniform === 'summer' || uniform === 'longhaul' || uniform === 'vintage'
    ? uniform
    : uniformStyleOf(uniform);
  const mk = mood ? MOOD_MARK[mood] : null;
  const art = staffKey(gender, actualPose, uniStyle);
  return (
    <div
      className={`staffimg ${mood ? 'act-' + mood : ''} ${className || ''}`}
      style={style}
      data-uniform={uniStyle}
      data-rank={typeof rank === 'number' ? rank : undefined}
    >
      <Img k={art} key={art} className="staff-pose" />
      {typeof rank === 'number' && rank > 0 && (
        <RankAccessoryOverlay style={uniStyle} g={gender} pose={actualPose} rank={rank} />
      )}
      {mk && <Img k={mk} key={mood} className={`staff-mark m-${mood}`} />}
    </div>
  );
}

// 旅客情緒符號（暫代旅客表情差分）
export function Emote({ expr }: { expr: Expr }) {
  const k: ArtKey | null = expr === 'confused' ? 'e_question' : expr === 'anxious' ? 'e_sweat2' : expr === 'angry' ? 'e_excl' : expr === 'thankful' || expr === 'happy' ? 'e_heart' : null;
  if (!k) return null;
  return <Img k={k} className={`emote emote-${expr}`} />;
}


// UI 小圖示（依設定稿按鈕圖示風格重繪：粗深色描邊＋粉彩填色）
const O = '#3F4A63';
export function Glyph({ name, size = 30 }: { name: 'check' | 'search' | 'hand' | 'chat' | 'scan' | 'pause' | 'plane' | 'clock' | 'gear' | 'book' | 'badge' | 'back'; size?: number }) {
  const s = { stroke: O, strokeWidth: 2.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const g: Record<string, React.ReactNode> = {
    check: <path d="M6 17 L13 24 L27 8" {...s} stroke="#3E9B4F" strokeWidth={5} fill="none" />,
    search: <g><circle cx="13" cy="13" r="8" fill="#FFF3C9" {...s} stroke="#E0952B" strokeWidth={3.4} /><path d="M19 19 L27 27" {...s} stroke="#E0952B" strokeWidth={4} /></g>,
    hand: <g><path d="M3 15 L10 9 Q13 7 16 9 L20 12 L27 9 L30 15 L22 23 Q19 26 15 23 L8 19 Z" fill="#E9DDFB" {...s} stroke="#7C5BC4" /><path d="M14 13 Q17 16 21 14" {...s} stroke="#7C5BC4" fill="none" /></g>,
    chat: <g><path d="M5 8 Q5 4 9 4 L25 4 Q29 4 29 8 L29 19 Q29 23 25 23 L14 23 L8 28 L9 23 Q5 23 5 19 Z" fill="#fff" {...s} stroke="#D2566B" /><circle cx="12" cy="13.5" r="1.8" fill="#D2566B" /><circle cx="17" cy="13.5" r="1.8" fill="#D2566B" /><circle cx="22" cy="13.5" r="1.8" fill="#D2566B" /></g>,
    scan: <g><path d="M4 10 V6 Q4 4 6 4 H10 M22 4 H26 Q28 4 28 6 V10 M28 22 V26 Q28 28 26 28 H22 M10 28 H6 Q4 28 4 26 V22" {...s} fill="none" strokeWidth={3} /><path d="M9 16 H23" {...s} stroke="#E0566B" strokeWidth={3.2} /></g>,
    pause: <g><rect x="8" y="6" width="6" height="20" rx="3" fill={O} /><rect x="18" y="6" width="6" height="20" rx="3" fill={O} /></g>,
    plane: <path d="M4 18 L12 16 L18 5 Q20 3 21 5 L19 15 L27 13 Q30 13 29 16 L19 20 L13 28 Q11 29 11 27 L13 21 L5 21 Q3 20 4 18 Z" fill="#fff" {...s} stroke="#4B78B8" />,
    clock: <g><circle cx="16" cy="17" r="11" fill="#fff" {...s} stroke="#D2566B" strokeWidth={3} /><path d="M16 11 V17 L20 20" {...s} stroke="#D2566B" fill="none" /><path d="M12 3 H20" {...s} stroke="#D2566B" strokeWidth={3} /></g>,
    gear: <g><circle cx="16" cy="16" r="9" fill="#D8F0E4" {...s} stroke="#4E9C7C" strokeWidth={3} strokeDasharray="4 2.5" /><circle cx="16" cy="16" r="4" fill="#fff" {...s} stroke="#4E9C7C" /></g>,
    book: <g><rect x="6" y="4" width="20" height="24" rx="3" fill="#FFE9EC" {...s} stroke="#D2566B" /><path d="M11 11 H21 M11 16 H21 M11 21 H17" {...s} stroke="#D2566B" /></g>,
    badge: <g><rect x="4" y="7" width="24" height="18" rx="3" fill="#E4EFFC" {...s} stroke="#4B78B8" /><circle cx="11" cy="15" r="3" fill="#F6C6C6" stroke="#4B78B8" strokeWidth={1.8} /><path d="M17 13 H24 M17 18 H22" {...s} stroke="#4B78B8" /></g>,
    back: <path d="M20 6 L10 16 L20 26" {...s} strokeWidth={3.6} fill="none" />,
  };
  return <svg viewBox="0 0 32 32" width={size} height={size} style={{ flexShrink: 0 }}>{g[name]}</svg>;
}
