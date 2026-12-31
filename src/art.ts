// 遊戲素材匯入表。
// - 角色／背景／UI：素材包 boarding_five_minutes_assets.zip（已清理碎片、裁切固定文字）
// - v5/：V5 美術增補包 boarding_v5_art_booster.zip（已去除約 1～2px 去背白邊，屬初步修整）
// - ev_*、e_*、logo、p_coin/p_star/p_heart/p_pass/p_seat/p_headphones/p_coffee：先前提供的美術設定稿
// 更新素材時以同名檔案覆蓋即可。
import bg_gate from './assets/bg_gate.png';
import bg_gate_hkg from './assets/bg_gate_hkg.png';
import pax_hkg_transfer from './assets/pax_hkg_transfer.png';
import bg_gate_cts from './assets/bg_gate_cts.png';
import pax_cts_winter from './assets/pax_cts_winter.png';
import ev_winterCarry from './assets/ev_winterCarry.png';
import ic_reannounce from './assets/ic_reannounce.png';
import e_excl from './assets/e_excl.png';
import e_heart from './assets/e_heart.png';
import e_question from './assets/e_question.png';
import e_sweat2 from './assets/e_sweat2.png';
import ev_bigBag from './assets/ev_bigBag.png';
import ev_captain from './assets/ev_captain.png';
import ev_dupSeat from './assets/ev_dupSeat.png';
// 第一波美術視覺強化（Iris 2026-12-23）：lostPass／dutyFree 專屬事件圖示（取代原本複用的 ev_scanFail／ev_bigBag）
import ev_dutyFree from './assets/ev_dutyFree.png';
import ev_lostPass from './assets/ev_lostPass.png';
// 第一波 4 個新成就的專屬徽章（128×128 去背 PNG）
import badge_seoul_shopper from './assets/badge_seoul_shopper.png';
import badge_lost_found from './assets/badge_lost_found.png';
import badge_jfk_gatekeeper from './assets/badge_jfk_gatekeeper.png';
import badge_global_master from './assets/badge_global_master.png';
import badge_hkg_transfer from './assets/badge_hkg_transfer.png';
import badge_world_3 from './assets/badge_world_3.png';
import badge_world_5 from './assets/badge_world_5.png';
import badge_world_7 from './assets/badge_world_7.png';
import badge_global_master_7 from './assets/badge_global_master_7.png';
import badge_cts_carry from './assets/badge_cts_carry.png';
import ev_gateChange from './assets/ev_gateChange.png';
import ev_late from './assets/ev_late.png';
import ev_passport from './assets/ev_passport.png';
import ev_scanFail from './assets/ev_scanFail.png';
import ev_seatChange from './assets/ev_seatChange.png';
import ev_wheelchair from './assets/ev_wheelchair.png';
import ev_wrongGate from './assets/ev_wrongGate.png';
import fg_counter from './assets/fg_counter.png';
import ic_allow from './assets/ic_allow.png';
import ic_assist from './assets/ic_assist.png';
import ic_hold from './assets/ic_hold.png';
import ic_score from './assets/ic_score.png';
import ic_timer from './assets/ic_timer.png';
import logo from './assets/logo.png';
import p_coffee from './assets/p_coffee.png';
import p_coin from './assets/p_coin.png';
import p_headphones from './assets/p_headphones.png';
import p_heart from './assets/p_heart.png';
import p_pass from './assets/p_pass.png';
import p_passport from './assets/p_passport.png';
import p_plane from './assets/p_plane.png';
import p_scanner from './assets/p_scanner.png';
import p_seat from './assets/p_seat.png';
import p_star from './assets/p_star.png';
import p_suit_blue from './assets/p_suit_blue.png';
import p_suit_pink from './assets/p_suit_pink.png';
import pax_business from './assets/pax_business.png';
import pax_family from './assets/pax_family.png';
import pax_foreign from './assets/pax_foreign.png';
import pax_lost from './assets/pax_lost.png';
import pax_rush from './assets/pax_rush.png';
import pax_special from './assets/pax_special.png';
import pax_vacation from './assets/pax_vacation.png';
import staff_female from './assets/staff_female.png';
import staff_male from './assets/staff_male.png';
import v5_pax_accessibility from './assets/v5/pax_accessibility.png';
import v5_pax_businesswoman from './assets/v5/pax_businesswoman.png';
import v5_pax_late from './assets/v5/pax_late.png';
import v5_pax_parent_child from './assets/v5/pax_parent_child.png';
import v5_pax_senior from './assets/v5/pax_senior.png';
import v5_pax_tourist from './assets/v5/pax_tourist.png';
import v5_staff_female_computer from './assets/v5/staff_female_computer.png';
import v5_staff_female_guide from './assets/v5/staff_female_guide.png';
import v5_staff_female_scan from './assets/v5/staff_female_scan.png';
import v5_staff_female_welcome from './assets/v5/staff_female_welcome.png';
import v5_staff_male_check from './assets/v5/staff_male_check.png';
import v5_staff_male_welcome from './assets/v5/staff_male_welcome.png';
import v6_pax_businesswoman_angry from './assets/v6/pax_businesswoman_angry.png';
import v6_pax_businesswoman_worried from './assets/v6/pax_businesswoman_worried.png';
import v6_staff_male_computer from './assets/v6/staff_male_computer.png';
// v6/stroller/：V6.4 娃娃車機邊托運素材包（Issue #13）。車／袋子／行李條保留原畫布與錨點；機邊同事裁掉透明留白並縮到 560px 高；
// 抱寶寶的親子旅客為 PR #14 重畫版（family_v2，沿用 V5 親子旅客的 Q 版比例，265×560 原樣放入）
import stroller_empty from './assets/v6/stroller/stroller_empty.png';
import stroller_bagged from './assets/v6/stroller/stroller_bagged.png';
import stroller_bag_tag from './assets/v6/stroller/stroller_bag_tag.png';
import stroller_ramp_staff from './assets/v6/stroller/stroller_ramp_staff.png';
import stroller_family from './assets/v6/stroller/stroller_family.png';
// v6/noshow/：V6.5 未到旅客處理 UI 素材包（Issue #15，Milu）。96×96 透明 PNG 原樣放入，畫面上以 20–28 CSS px 顯示；SVG 原稿只留在 original_assets/v6_5_noshow
import fc_clue from './assets/v6/noshow/fc_clue.png';
import fc_staff_busy from './assets/v6/noshow/fc_staff_busy.png';
import fc_bag_tag from './assets/v6/noshow/fc_bag_tag.png';
import fc_offload_done from './assets/v6/noshow/fc_offload_done.png';
// v6/wheelchair/：V6.6 輪椅機邊交接素材包（Issue #16，Milu FMB-issue16-wheelchair）。透明 PNG 原樣放入；SVG 原稿與樣板只留在 original_assets/v6_6_wheelchair
import wc_personal_empty from './assets/v6/wheelchair/personal_chair_empty.png';
import wc_personal_tagged from './assets/v6/wheelchair/personal_chair_tagged.png';
import wc_airline_empty from './assets/v6/wheelchair/airline_chair_empty.png';
import wc_to_bridge from './assets/v6/wheelchair/airline_chair_to_bridge.png';
import wc_ramp_handoff from './assets/v6/wheelchair/ramp_staff_chair_handoff.png';
// uniforms/：Issue #60 制服換裝系統（3 套剪裁新款式 × 7 動作，WebP 品質 90）
import uni_f_summer_welcome from './assets/uniforms/staff_female_summer_welcome.webp';
import uni_f_summer_scan from './assets/uniforms/staff_female_summer_scan.webp';
import uni_f_summer_computer from './assets/uniforms/staff_female_summer_computer.webp';
import uni_f_summer_guide from './assets/uniforms/staff_female_summer_guide.webp';
import uni_m_summer_welcome from './assets/uniforms/staff_male_summer_welcome.webp';
import uni_m_summer_check from './assets/uniforms/staff_male_summer_check.webp';
import uni_m_summer_computer from './assets/uniforms/staff_male_summer_computer.webp';
import uni_f_longhaul_welcome from './assets/uniforms/staff_female_longhaul_welcome.webp';
import uni_f_longhaul_scan from './assets/uniforms/staff_female_longhaul_scan.webp';
import uni_f_longhaul_computer from './assets/uniforms/staff_female_longhaul_computer.webp';
import uni_f_longhaul_guide from './assets/uniforms/staff_female_longhaul_guide.webp';
import uni_m_longhaul_welcome from './assets/uniforms/staff_male_longhaul_welcome.webp';
import uni_m_longhaul_check from './assets/uniforms/staff_male_longhaul_check.webp';
import uni_m_longhaul_computer from './assets/uniforms/staff_male_longhaul_computer.webp';
import uni_f_vintage_welcome from './assets/uniforms/staff_female_vintage_welcome.webp';
import uni_f_vintage_scan from './assets/uniforms/staff_female_vintage_scan.webp';
import uni_f_vintage_computer from './assets/uniforms/staff_female_vintage_computer.webp';
import uni_f_vintage_guide from './assets/uniforms/staff_female_vintage_guide.webp';
import uni_m_vintage_welcome from './assets/uniforms/staff_male_vintage_welcome.webp';
import uni_m_vintage_check from './assets/uniforms/staff_male_vintage_check.webp';
import uni_m_vintage_computer from './assets/uniforms/staff_male_vintage_computer.webp';
// 香港商務哥事件卡 ev_transferRush 暫沿用既有「趕時間」圖示 ev_late（美術等平衡確認後另案出圖）
export const ART = { badge_seoul_shopper, badge_lost_found, badge_jfk_gatekeeper, badge_global_master, badge_hkg_transfer, badge_world_3, badge_world_5, badge_world_7, badge_global_master_7, badge_cts_carry, bg_gate, bg_gate_hkg, bg_gate_cts, e_excl, e_heart, e_question, e_sweat2, ev_bigBag, ev_captain, ev_dupSeat, ev_dutyFree, ev_gateChange, ev_late, ev_transferRush: ev_late, ev_winterCarry, ev_lostPass, ev_passport, ev_scanFail, ev_seatChange, ev_wheelchair, ev_wrongGate, fg_counter, ic_allow, ic_assist, ic_hold, ic_reannounce, ic_score, ic_timer, logo, p_coffee, p_coin, p_headphones, p_heart, p_pass, p_passport, p_plane, p_scanner, p_seat, p_star, p_suit_blue, p_suit_pink, pax_business, pax_family, pax_foreign, pax_lost, pax_rush, pax_special, pax_vacation, pax_hkg_transfer, pax_cts_winter, staff_female, staff_male, v5_pax_accessibility, v5_pax_businesswoman, v5_pax_late, v5_pax_parent_child, v5_pax_senior, v5_pax_tourist, v5_staff_female_computer, v5_staff_female_guide, v5_staff_female_scan, v5_staff_female_welcome, v5_staff_male_check, v5_staff_male_welcome, v6_pax_businesswoman_angry, v6_pax_businesswoman_worried, v6_staff_male_computer, stroller_empty, stroller_bagged, stroller_bag_tag, stroller_ramp_staff, stroller_family, fc_clue, fc_staff_busy, fc_bag_tag, fc_offload_done, wc_personal_empty, wc_personal_tagged, wc_airline_empty, wc_to_bridge, wc_ramp_handoff, uni_f_summer_welcome, uni_f_summer_scan, uni_f_summer_computer, uni_f_summer_guide, uni_m_summer_welcome, uni_m_summer_check, uni_m_summer_computer, uni_f_longhaul_welcome, uni_f_longhaul_scan, uni_f_longhaul_computer, uni_f_longhaul_guide, uni_m_longhaul_welcome, uni_m_longhaul_check, uni_m_longhaul_computer, uni_f_vintage_welcome, uni_f_vintage_scan, uni_f_vintage_computer, uni_f_vintage_guide, uni_m_vintage_welcome, uni_m_vintage_check, uni_m_vintage_computer };
export type ArtKey = keyof typeof ART;
