import React from 'react';
import { ART, type ArtKey } from '../art';
import type { Expr } from '../types';

export const brokenAssets = new Set<string>();
function reportBroken(k: string) { brokenAssets.add(k); try { console.warn('[登機前五分鐘] 素材載入失敗：', k); } catch { /* */ } }

export function Img({ k, className, style, alt = '' }: { k: ArtKey; className?: string; style?: React.CSSProperties; alt?: string }) {
  // 素材載入失敗時：隱藏破圖示並記錄，不以其他圖形替代（避免破壞美術一致性）
  const [broken, setBroken] = React.useState(false);
  return <img src={ART[k]} className={className} style={broken ? { ...style, visibility: 'hidden' } : style} alt={alt} draggable={false}
    onError={() => { if (!broken) { setBroken(true); reportBroken(k); } }} />;
}

// ===== 地勤動作與表情（V5 增補素材）=====
// 對照表（不從檔名假設動作，以實際圖片內容為準）：
//   v5_staff_female_welcome  女地勤・張手歡迎、示意      → 歡迎旅客、請旅客稍候、感謝旅客
//   v5_staff_female_scan     女地勤・手持掃描器與登機證 → 掃描登機證
//   v5_staff_female_computer 女地勤・在櫃檯操作電腦     → 處理突發事件、查詢系統
//   v5_staff_female_guide    女地勤・手指前方指引       → 確認登機、指引前往登機通道
//   v5_staff_male_welcome    男地勤・張手歡迎、示意      → 歡迎、指引、感謝
//   v5_staff_male_check      男地勤・雙手拿登機證查看   → 掃描、查驗、處理事件
//   v6_staff_male_computer   男地勤・操作電腦（V6 第 3 輪驗收通過） → 處理事件、查詢
// 男地勤沒有「操作電腦」「指引」動作，分別以「查看登機證」「歡迎示意」代替（缺少的素材列在 README）。
export type StaffMood = 'happy' | 'focus' | 'confused' | 'nervous' | 'surprised' | 'thankful' | 'success' | 'scan' | 'guide';
export type StaffPose = 'welcome' | 'scan' | 'computer' | 'guide';
export const MOOD_MARK: Record<StaffMood, ArtKey | null> = {
  happy: null, focus: null, scan: null, guide: null, confused: 'e_question', nervous: 'e_sweat2', surprised: 'e_excl', thankful: 'e_heart', success: 'p_star',
};
const MOOD_POSE: Record<StaffMood, StaffPose> = {
  happy: 'welcome', thankful: 'welcome', focus: 'scan', scan: 'scan', confused: 'computer', nervous: 'computer', surprised: 'computer', success: 'guide', guide: 'guide',
};
const POSE_ART: Record<'f' | 'm', Record<StaffPose, ArtKey>> = {
  f: { welcome: 'v5_staff_female_welcome', scan: 'v5_staff_female_scan', computer: 'v5_staff_female_computer', guide: 'v5_staff_female_guide' },
  m: { welcome: 'v5_staff_male_welcome', scan: 'v5_staff_male_check', computer: 'v6_staff_male_computer', guide: 'v5_staff_male_welcome' },
};
export const staffKey = (g: 'f' | 'm' | undefined, pose: StaffPose = 'welcome'): ArtKey => POSE_ART[g === 'm' ? 'm' : 'f'][pose];
export function StaffImg({ g, mood, pose, className, style }: { g: 'f' | 'm' | undefined; mood?: StaffMood; pose?: StaffPose; className?: string; style?: React.CSSProperties }) {
  const mk = mood ? MOOD_MARK[mood] : null;
  const art = staffKey(g, pose || (mood ? MOOD_POSE[mood] : 'welcome'));
  return (<div className={`staffimg ${mood ? 'act-' + mood : ''} ${className || ''}`} style={style}>
    <Img k={art} key={art} className="staff-pose" />
    {mk && <Img k={mk} key={mood} className={`staff-mark m-${mood}`} />}
  </div>);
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
