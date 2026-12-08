import type React from 'react';
import fgMask from '../assets/bg_gate_fgmask.png';

/**
 * bg_gate 的「室內前景」遮罩：窗外天空透明、其他（窗框、Gate 看板、牆面、航班看板）不透明。
 * 把同一張背景再疊一次並套上這個遮罩，夾在中間的飛機就只會從窗戶的天空露出來。
 * 遮罩由 tools/make_sky_mask.py 從 bg_gate.png 產生；換背景圖時要重新產生。
 * mask-size: cover＋置中，與背景圖 object-fit: cover 的裁切方式相同，兩者永遠對齊。
 */
export const FG_STYLE: React.CSSProperties = {
  maskImage: `url(${fgMask})`, WebkitMaskImage: `url(${fgMask})`,
  maskSize: 'cover', WebkitMaskSize: 'cover',
  maskPosition: 'center', WebkitMaskPosition: 'center',
  maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat',
};
