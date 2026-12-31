import type React from 'react';
import fgMask from '../assets/bg_gate_fgmask.png';
import type { ArtKey } from '../art';

/**
 * bg_gate 的「室內前景」遮罩：窗外天空透明、其他（窗框、Gate 看板、牆面、航班看板）不透明。
 * 把同一張背景再疊一次並套上這個遮罩，夾在中間的飛機就只會從窗戶的天空露出來。
 * 遮罩由 tools/make_sky_mask.py 從 bg_gate.png 產生；換背景圖時要重新產生。
 * 香港專屬背景 bg_gate_hkg、札幌專屬背景 bg_gate_cts 與 bg_gate 構圖相同（窗框、Gate 看板、櫃檯位置一致），共用這張遮罩。
 * mask-size: cover＋置中，與背景圖 object-fit: cover 的裁切方式相同，兩者永遠對齊。
 */
export const FG_STYLE: React.CSSProperties = {
  maskImage: `url(${fgMask})`, WebkitMaskImage: `url(${fgMask})`,
  maskSize: 'cover', WebkitMaskSize: 'cover',
  maskPosition: 'center', WebkitMaskPosition: 'center',
  maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat',
};

/**
 * 登機門背景圖：底圖與 .bg-fg 前景遮罩圖層都要用同一張。
 * 只有香港、札幌航線的預設白天場景（s_day）換成專屬 bg_gate_hkg／bg_gate_cts；玩家購買的黃昏／夜間場景維持 bg_gate＋原本調色。
 */
const DAY_BG: Partial<Record<string, ArtKey>> = { hkg: 'bg_gate_hkg', cts: 'bg_gate_cts' };
export function gateBg(destId: string | undefined, scene: string): ArtKey {
  return (scene === 's_day' && destId ? DAY_BG[destId] : undefined) ?? 'bg_gate';
}
