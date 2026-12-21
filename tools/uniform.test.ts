// Issue #60：制服換裝系統與 5 階升職配件單元測試
import {
  UNIFORMS, DEFAULT_UNIFORM_ID, RANK_ACCESSORIES, ACCESSORY_ANCHORS,
  resolveUniformId, uniformStyleOf, resolveStaffUniform, purchaseOrEquipUniform, rankAccessoryOf,
} from '../src/uniforms';
import { defaultSave, migrateSave } from '../src/save';

let fail = 0;
const ok = (name: string, cond: boolean, info?: unknown) => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + JSON.stringify(info)}`);
  if (!cond) fail++;
};

// 1. 目錄與價格檢查
{
  ok('共有 4 款制服（預設 1 ＋ 付費 3）', UNIFORMS.length === 4, UNIFORMS.map((u) => u.id));
  const paid = UNIFORMS.filter((u) => u.cost > 0);
  ok('3 套付費款式價格為 200 / 300 / 300，合計 800 幣',
    paid.length === 3 && paid.reduce((s, u) => s + u.cost, 0) === 800,
    paid.map((u) => [u.id, u.cost]));
  ok('預設制服為免費 u_navy', UNIFORMS[0].id === DEFAULT_UNIFORM_ID && UNIFORMS[0].cost === 0);
}

// 2. 購買、扣幣、換穿、餘額不足、防重複扣款
{
  const s0 = { ...defaultSave(), coins: 500 };
  const r1 = purchaseOrEquipUniform(s0, 'u_summer');
  ok('購買夏季短袖款（200 幣）成功並自動換穿',
    r1.status === 'purchased' && r1.save.coins === 300 && r1.save.uniform === 'u_summer' && r1.save.owned.includes('u_summer'), r1);

  const rDup = purchaseOrEquipUniform(r1.save, 'u_summer');
  ok('重複點擊已穿戴款式不重複扣款',
    rDup.status === 'already_equipped' && rDup.save.coins === 300, rDup);

  const rBack = purchaseOrEquipUniform(r1.save, 'u_navy');
  ok('切換回免費預設制服不扣幣',
    rBack.status === 'equipped' && rBack.save.coins === 300 && rBack.save.uniform === 'u_navy', rBack);

  const rReEquip = purchaseOrEquipUniform(rBack.save, 'u_summer');
  ok('換穿已擁有款式不重複扣款',
    rReEquip.status === 'equipped' && rReEquip.save.coins === 300 && rReEquip.save.uniform === 'u_summer', rReEquip);

  const r2 = purchaseOrEquipUniform(rReEquip.save, 'u_longhaul');
  ok('剛好 300 幣可購買長程線大衣款，餘額歸 0',
    r2.status === 'purchased' && r2.save.coins === 0 && r2.save.uniform === 'u_longhaul', r2);

  const rPoor = purchaseOrEquipUniform(r2.save, 'u_vintage');
  ok('遊戲幣不足時阻擋購買且不改動存檔',
    rPoor.status === 'insufficient_coins' && rPoor.save.coins === 0 && rPoor.save.uniform === 'u_longhaul' && !rPoor.save.owned.includes('u_vintage'), rPoor);

  const rBad = purchaseOrEquipUniform(r2.save, 'u_nonexistent');
  ok('無效制服 ID 被安全忽略', rBad.status === 'invalid' && rBad.save === r2.save);
}

// 3. 存檔遷移向後相容性
{
  const v1 = migrateSave({
    coins: 520, xp: 300, owned: ['u_navy', 's_day', 'u_mint', 'l_plant'], uniform: 'u_mint', scene: 's_day',
  });
  ok('舊版 v1 存檔含廢棄 u_mint 安全退回 u_navy 且保留金幣與經驗',
    v1.uniform === 'u_navy' && v1.coins === 520 && v1.xp === 300 && v1.owned.includes('l_plant'), v1);

  const tampered = migrateSave({ coins: 100, owned: ['u_navy'], uniform: 'u_vintage' });
  ok('未擁有的付費款式無法透過竄改存檔直接穿戴', tampered.uniform === 'u_navy', tampered);

  const valid = migrateSave({ coins: 100, owned: ['u_navy', 'u_vintage'], uniform: 'u_vintage' });
  ok('已擁有的付費款式讀檔後完整保留', valid.uniform === 'u_vintage' && valid.owned.includes('u_vintage'), valid);

  const missing = migrateSave({ coins: 50 });
  ok('缺少 uniform 欄位時補齊為 u_navy', missing.uniform === 'u_navy' && missing.owned.includes('u_navy'));
}

// 4. 玩家 vs 學長姐（同事）制服解析
{
  ok('玩家本人套用已購制服',
    resolveStaffUniform({ isPlayer: true, saveUniform: 'u_vintage', owned: ['u_navy', 'u_vintage'] }) === 'vintage');
  ok('玩家試穿預覽優先於目前穿著',
    resolveStaffUniform({ isPlayer: true, saveUniform: 'u_navy', owned: ['u_navy'], previewUniform: 'u_longhaul' }) === 'longhaul');
  ok('學長姐／同事永遠維持預設制服（即使玩家穿著或試穿付費款）',
    resolveStaffUniform({ isPlayer: false, saveUniform: 'u_vintage', owned: ['u_navy', 'u_vintage'], previewUniform: 'u_summer' }) === 'default');
  ok('uniformStyleOf 對未知字串安全回傳 default', uniformStyleOf('unknown') === 'default' && resolveUniformId('u_mint') === 'u_navy');
}

// 5. 5 階升職免費配件與 28 組定位點完整性
{
  ok('共有 5 階職級配件定義', RANK_ACCESSORIES.length === 5);
  ok('實習生無配件、服務員銀邊名牌、資深薄荷綠領巾、督導一槓銀肩章、主管金色領巾＋兩槓金肩章',
    !rankAccessoryOf(0).nameplateSilver &&
    rankAccessoryOf(1).nameplateSilver && !rankAccessoryOf(1).scarfColor &&
    rankAccessoryOf(2).scarfColor === 'mint' && !rankAccessoryOf(2).epaulet &&
    rankAccessoryOf(3).scarfColor === 'mint' && rankAccessoryOf(3).epaulet === 'silver1' &&
    rankAccessoryOf(4).scarfColor === 'gold' && rankAccessoryOf(4).epaulet === 'gold2');
  ok('超出範圍的職級安全鉗制', rankAccessoryOf(-3).tier === 0 && rankAccessoryOf(99).tier === 4);

  let anchorCount = 0;
  for (const st of ['default', 'summer', 'longhaul', 'vintage'] as const) {
    for (const g of ['f', 'm'] as const) {
      for (const p of ['welcome', 'scan', 'computer', 'guide'] as const) {
        const a = ACCESSORY_ANCHORS[st][g][p];
        if (a && a.w > 0 && a.h > 0 && a.neck && a.badge && a.ls && a.rs) anchorCount++;
      }
    }
  }
  ok('4 款式 × 2 性別 × 4 動作 = 32 組配件定位點皆完整', anchorCount === 32, { anchorCount });
}

if (fail) { console.error(`FAIL: ${fail} tests failed`); process.exit(1); }
console.log('ALL UNIFORM TESTS PASSED');
