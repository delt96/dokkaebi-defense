import { STORAGE_MAX_GRADE, hasFreeCell, isTamedKind, jigeCandidates, unitDefFast, type GameState, type ShopView } from '@dorandi/logic';
import { GRADE_COLOR, type WinPlace } from '../layout';
import {
  ATTACK_RANGE_HINT, BIG_REACH_TEXT, BIG_TAG_TEXT, REPLACE_ITEM_TEXT, attackRangeText, auraCapText, baseSpec, cardRangeText, combineNoteLines, combineOptions, itemShareText, nextCombines, rightModel,
  summonOddsText, unitCard, upgradeInfoText, upgradeRows, type CombineOption, type NextList, type UnitCard,
} from './models';
import { el, esc, setHtml } from './dom';
import { typeBadgeHtml } from './badge';
import { STORE_ALL_KEY, STORE_KEY, unitFaceHtml } from './storage';
import { nextListHtml, recipeRowHtml } from './next-list';
import { roleText, type RoleTag } from './dex-roles';
import { pinButton } from './target';
import { rightBarHtml, winHeadHtml } from './windows';
import { firstTip, type FirstTip, type TipKey } from './first-visit';
import { keyOf, type NumKeyMap } from './numkeys';

/** `market`: stage 3 shows a 장터 (B) button; true while the panel is open. `quests`: the 60-round quest box, laid at the
 * bottom above the dex button; the settings gear sits under both. */
export interface RightOpts { online?: boolean; notices?: string[]; market?: boolean; quests?: string; heldCoins?: number; coinGlow?: boolean }

export function renderRight(state: GameState, opts: RightOpts = {}): void {
  const m = rightModel(state);
  const needSlot = opts.online === true && !hasFreeCell(state);
  setHtml(el('right'), `
    <div class="res"><b>도깨비불 (뽑기)</b><span>${state.tokens}</span></div>
    <div class="res"><b>엽전</b><span${opts.coinGlow ? ' class="coin-glow"' : ''}>${state.coins - (opts.heldCoins ?? 0)}</span></div>
    <div class="res"><b>메밀묵</b><span>${state.buckwheat}</span></div>
    <button class="big" data-action="summon" title="${esc(summonOddsText(state.data, state.round))}" ${m.canSummon ? '' : 'disabled'}>뚝딱! (${state.tokens}번)</button>
    ${needSlot ? '<div class="need-slot">빈칸 필요</div>' : ''}
    <button data-action="convert" ${m.canConvert ? '' : 'disabled'}>불 1개 → ${state.data.balance.tokens.toCoins}냥</button>
    <button data-action="openUpgrades">강화 (E)</button>
    ${opts.market === undefined ? '' : `<button data-action="toggleMarket" class="market-btn" aria-pressed="${opts.market}">장터 (B)</button>`}
    ${opts.notices?.length ? `<div class="notices">${opts.notices.map(n => `<div>${esc(n)}</div>`).join('')}</div>` : ''}
    <div class="right-foot">${opts.quests ?? ''}<button class="dex-open" data-action="openDex">도감 (D)</button>
    </div>`);
}

const itemShare = (card: UnitCard, kind: 'attack' | 'speed'): string => (itemShareText(card, kind) ? ` (+${Math.round(card.share[kind] * 100)}%)` : '');

const notesHtml = (lines: string[]): string => (lines.length ? `<ul class="card-notes">${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '');

/** A stat cell of the 상세 window; `bonus` is the upgrade/aura/item part as a fraction, shown only when there is one. */
function statHtml(label: string, value: string, bonus = 0, bonusLabel = '', hint = ''): string {
  const extra = bonus > 0 ? ` <span class="ud-bonus" title="강화·오라·아이템 포함">${bonusLabel}+${Math.round(bonus * 100)}%</span>` : '';
  return `<div class="ud-stat"${hint ? ` title="${esc(hint)}"` : ''}><dt>${label}</dt><dd>${value}${extra}</dd></div>`;
}

/** A number of the recipe's result beside the current unit's ("120 → 340"), green when it is better. */
function specCell(label: string, from: number, to: number, unit: string, lowerIsBetter = false, text = (n: number) => `${n}${unit}`): string {
  const better = lowerIsBetter ? to < from : to > from;
  const worse = lowerIsBetter ? to > from : to < from;
  return `<span class="rs-cell"><i>${label}</i> ${text(from)} → <b class="${better ? 'rs-up' : worse ? 'rs-down' : ''}">${text(to)}</b></span>`;
}

/**
 * What the recipe's result is, before upgrades: its attack, interval and range against the selected unit's, its roles,
 * then one line per skill — the higher unit's own spec, so the player can tell what the combine gives.
 */
function resultSpecHtml(state: GameState, fromId: string, resultId: string): string {
  const from = baseSpec(state.data, fromId);
  const to = baseSpec(state.data, resultId);
  const range = (n: number) => attackRangeText(state.data, n);
  const cells = specCell('공격력', from.attack, to.attack, '') + specCell('간격', from.interval, to.interval, '초', true)
    + specCell('사거리', from.range, to.range, '', false, range);
  const roles = to.roles.length ? `<div class="dex-roles">${to.roles.map(t => `<span class="role-tag role-${t.role}">${roleText(t)}</span>`).join('')}</div>` : '';
  const skills = to.skills.length ? `<ul class="rs-skills">${to.skills.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="ud-empty">특수 능력 없음</p>';
  return `<div class="result-spec" title="강화·오라 빼고 비교"><div class="rs-stats">${cells}</div>${roles}${skills}</div>`;
}

const sectionHtml = (title: string, body: string): string => `<section class="ud-sec"><h3>${title}</h3>${body}</section>`;

/**
 * The 상세 window: a fixed head (grade dot, name, grade, type badge, close) over a body that scrolls on its own —
 * stats, then 능력 (one line per effect), 메모 (stage 3 notes) and 조합.
 */
export function unitDetailsHtml(state: GameState, selected: number, target: string | null = null): string {
  const card = unitCard(state, selected)!;
  const unit = state.slots[selected]!;
  const options = combineOptions(state, selected, target).map(option => {
    const notes = combineNoteLines(state.data, option.result, true);
    return `<div class="recipe"><div class="recipe-head">${recipeRowHtml(state, option, { unitId: unit.id, fullBadge: true })}${pinButton(option.result, target)}</div>${resultSpecHtml(state, unit.defId, option.result)}${notesHtml(notes)}</div>`;
  });
  const head = winHeadHtml({
    side: 'left',
    titleHtml: `${unitFaceHtml(unit.defId, card.name, card.grade)}<b class="ud-name">${esc(card.name)}</b>`
      + `<span class="ud-grade">${card.grade}등급${card.big ? ` · ${BIG_TAG_TEXT}` : ''}${card.hidden ? ' · 숨은 유닛' : ''}${card.item?.evolved ? ' · 진화' : ''}</span>${typeBadgeHtml(state.data, unit.defId)}`,
    closeLabel: '상세 닫기 (Tab)',
  });
  const stats = `<dl class="ud-stats">${statHtml('공격력', String(card.attack), card.attackBonus)}${statHtml('공격 간격', `${card.interval}초`, card.speedBonus, '속도 ')}${statHtml('사거리', cardRangeText(state.data, card).replace('사거리 ', ''), 0, '', ATTACK_RANGE_HINT)}${statHtml('판매가', `${card.sellPrice}냥`)}</dl>
    ${card.big ? `<p class="ud-reach">${BIG_REACH_TEXT}</p>` : ''}
    ${card.item ? `<p class="ud-item">아이템 ${esc(card.item.name)}${itemShare(card, 'attack') || itemShare(card, 'speed')}</p>` : ''}`;
  const cap = auraCapText(state.data, unitDefFast(state.data, unit.defId));
  const tagTitle = (t: RoleTag) => (t.role === 'aura' && cap ? ` title="${esc(cap)}"` : '');
  const roles = card.roles.length ? `<div class="dex-roles">${card.roles.map(t => `<span class="role-tag role-${t.role}"${tagTitle(t)}>${roleText(t)}</span>`).join('')}</div>` : '';
  const lines = card.skillText ? card.skillText.split(' / ') : [];
  const skill = lines.length ? `<ul class="ud-lines">${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="ud-empty">특수 능력 없음</p>';
  const body = [
    stats,
    sectionHtml('능력', roles + skill),
    sectionHtml('조합', `<div class="recipe-list">${options.join('') || '최종 조합입니다.'}</div>`),
  ].join('');
  return `<section class="win unit-details" role="dialog" aria-labelledby="win-left-title">${head}<div class="win-body ud-body">${body}</div></section>`;
}

/**
 * What the help line can name: a selected unit (and whether it fits in storage), stage 3's quests (J) and 지게 (R), the solo pause (P).
 * `tip`: what to do now, leading the line when nothing is selected (firstTip). `online`: Q opens the helper there instead of
 * flipping the scope. `moving`: the selected unit waits for the cell to move to.
 */
export interface HelpContext { selected?: boolean; storable?: boolean; quests?: boolean; jige?: boolean; pause?: boolean; tip?: FirstTip | null; online?: boolean; moving?: boolean }

/**
 * The hotkey help line under the board (the 단축키 안내 줄 setting hides it). With a unit selected it lists what that unit takes;
 * otherwise the board-wide keys. `hotkeys`: extra keys (stage 3 adds the market).
 */
export function helpLineHtml(hotkeys?: string, ctx: HelpContext = {}): string {
  if (ctx.moving) return helpHtml(['옮길 칸을 누르세요', 'Esc 취소']);
  if (ctx.selected) {
    return helpHtml(['Z/X/C 조합(판에 짝 표시)', 'S 판매', ...(ctx.storable ? [`${STORE_KEY} 보관`] : []), ...(ctx.jige ? ['R 지게'] : []), 'Tab 상세', 'M 옮기기', 'W 다음 조합', 'Esc 해제']);
  }
  const drop = new Set<TipKey>(ctx.tip?.drop ?? []);
  const keys = [
    ...(drop.has('W') ? [] : ['W 다음 조합 고르기']), ...(drop.has('Space') ? [] : ['Space 소환']), 'E 강화', 'D 도감', ctx.online ? 'Q 도우미' : 'Q 이 유닛/전체',
    ...(drop.has('G') ? [] : [`${STORE_ALL_KEY} 1·2등급 보관`]), ...(hotkeys ? [hotkeys] : []), '1~9 바로 사기', ...(ctx.quests ? ['J 퀘스트'] : []), ...(ctx.pause ? ['P 멈춤'] : []),
  ];
  return helpHtml(keys, ctx.tip?.text);
}

function helpHtml(keys: string[], tip?: string): string {
  const line = keys.map(esc).join(' · ');
  // the hidden ' · ' keeps the text one sentence for screen readers and copy while the tip and the keys sit on two lines
  return tip
    ? `<div class="card hint tipped"><b class="tip">${esc(tip)}</b><span class="hint-sep"> · </span><span class="hint-keys">${line}</span></div>`
    : `<div class="card hint">${line}</div>`;
}

/** The selected unit and the recipes its card offers (Z/X/C press them), in the next-list order for `target`. */
export function cardRecipes(state: GameState, selected: number | null, target: string | null = null): { unitId: number | null; recipes: CombineOption[] } {
  return {
    unitId: selected === null ? null : state.slots[selected]?.id ?? null,
    recipes: selected === null ? [] : combineOptions(state, selected, target),
  };
}

function compactRecipes(state: GameState, recipes: CombineOption[], unitId: number | null, visible: number): string {
  const rows = recipes.map(option => recipeRowHtml(state, option, { unitId, chips: false })).join('');
  const more = recipes.length - visible;
  return `<div class="card-recipes"><div class="combine-options" data-scroll-key="${unitId}" tabindex="0" aria-label="다음 조합">${rows}</div>
    ${more > 0 ? `<button class="recipe-more" data-action="unitDetails">+${more}개 더</button>` : ''}</div>`;
}

/** `armed`: a grade 3+ unit after the first S, waiting for the second. */
function sellButton(unitId: number | null, price: number, armed: boolean): string {
  return `<button data-action="sell" data-arg="${unitId}"${armed ? ' class="armed"' : ''}>${armed ? `한 번 더 누르면 판매 +${price}냥` : `판매(S) +${price}냥`}</button>`;
}

/** Whether the unit in `slot` can go to storage (grades 1-2), as the store command checks. */
function storable(state: GameState, slot: number | null): boolean {
  const unit = slot === null ? null : state.slots[slot];
  return !!unit && unitDefFast(state.data, unit.defId).grade <= STORAGE_MAX_GRADE;
}

/** Puts a grade 1-2 unit in storage, the same as dragging it there; higher grades get no button. */
function storeButton(state: GameState, selected: number, unitId: number | null): string {
  return unitId !== null && storable(state, selected)
    ? `<button data-action="store" data-arg="${unitId}" title="보관함에 넣기 (${STORE_KEY})">보관(${STORE_KEY})</button>` : '';
}

/** `explain` puts what a 지게 does in the button title (the solo panel keeps the row to one line). */
function jigeHtml(state: GameState, selected: number, unitId: number | null, jige: number | undefined, explain = false): string {
  return jige !== undefined && unitId !== null && jigeCandidates(state.data, state.slots[selected]!.defId).length > 0
    ? `<span class="jige-held" title="지게는 장터 묵 보따리에서 3% 확률로 함께 나옵니다">보유 지게 ${jige}개</span><button data-action="jigeOpen" data-arg="board:${unitId}"${explain ? ' title="지게: 같은 등급의 다른 유닛으로 바꿉니다"' : ''}${jige < 1 ? ' disabled' : ''}>R 지게 바꾸기</button>` : '';
}

/** One 붙이기 button per kind, the empty ones disabled; the unit id rides along so a moved board never gets the item on another unit. */
function attachButtons(shop: ShopView, unitId: number, tamed: boolean): string {
  return shop.items.filter(i => tamed || i.effect.kind !== 'evolve').map(i => i.held <= 0
    ? `<button disabled>${esc(i.name)} (0개)</button>`
    : `<button data-action="attachItem" data-arg="${esc(i.id)}@${unitId}">${esc(i.name)} (${i.held}개) 붙이기</button>`).join('');
}

/** Something is held, or the market is open to buy (every item is marketLocked until then). */
const shopLive = (shop: ShopView) => shop.items.some(i => i.held > 0 || i.why !== 'marketLocked');

/**
 * Solo: one 24px line over the action row, so the head and the list never move (B1); the shares are in the 상세 window.
 * Five held kinds do not fit 118px as buttons, so the line names the attached item and one 붙이기 ▾ opens the list above it.
 */
function itemLineHtml(card: UnitCard, unitId: number | null, shop: ShopView | null | undefined, tamed: boolean, open: boolean): string {
  if (!shop || unitId === null || (!card.item && !shopLive(shop))) return '';
  const held = shop.items.filter(i => i.held > 0 && (tamed || i.effect.kind !== 'evolve')).reduce((n, i) => n + i.held, 0);
  const warn = card.item ? REPLACE_ITEM_TEXT : '';
  const name = card.item
    ? `<span class="item-tag" aria-hidden="true">${esc(card.item.name.slice(0, 1))}</span> ${esc(card.item.name)}`
    : '<span class="item-none">아이템 없음</span>';
  const menuTitle = ['아이템 붙이기', warn].filter(Boolean).join(' · ');
  const menu = held
    ? `<button data-action="itemMenu" data-arg="${unitId}" aria-expanded="${open}" aria-haspopup="true" class="item-menu" title="${esc(menuTitle)}">붙이기 ▾ ${held}</button>`
    : '<span class="item-hint" title="장터(B) 아이템 탭에서 삽니다">장터(B)</span>';
  const pop = held && open ? itemPopHtml(card, unitId, shop, tamed) : '';
  return `<div class="unit-item-box"><div class="unit-item"><span class="ui-name">${name}</span>${menu}</div>${pop}</div>`;
}

function itemPopHtml(card: UnitCard, unitId: number, shop: ShopView, tamed: boolean): string {
  const none = !shop.items.some(i => i.held > 0) ? '<small class="item-hint">장터(B) 아이템 탭에서 삽니다</small>' : '';
  return `<div class="item-pop" role="group" aria-label="아이템 붙이기"><b>아이템 붙이기</b>${attachButtons(shop, unitId, tamed)}${none}
    ${card.item ? `<small class="item-warn">${esc(card.item.name)} · ${REPLACE_ITEM_TEXT}</small>` : ''}</div>`;
}

export interface CardItems { shop: ShopView | null; open: boolean }

/**
 * Online: the selected unit's one-line card under the board, or the help line (null hotkeys = 단축키 안내 줄 off).
 * Solo shows the card in the left panel (soloPanelHtml) and only the help line here. `moving`: the line asks for the cell
 * to move to, in place of the online card and even with the help line off (it is the only word on what the press waits for).
 * `owner`: another seat's lane is on screen ("2번 name의 유닛"), so the first-game tip (about my own board) stays off
 * and a selected unit gets a view-only card.
 */
export function renderBottom(
  state: GameState, selected: number | null, online = false, hotkeys?: string | null, jige?: number, sellArmed = false, target: string | null = null,
  moving = false, owner: string | null = null, items?: CardItems,
) {
  const pick = cardRecipes(state, selected, target);
  const card = online && selected !== null && !moving ? unitCard(state, selected) : null;
  const tip = hotkeys !== null && selected === null && !moving && owner === null ? firstTip(state, nextCombines(state).counts.all > 0) : null;
  const help = hotkeys === null && !moving ? '' : helpLineHtml(hotkeys ?? undefined, {
    selected: selected !== null && !!state.slots[selected], storable: storable(state, selected), quests: !!state.data.economy, jige: !!state.data.economy?.market, pause: !online, online,
    tip, moving,
  });
  if (!card) {
    setHtml(el('bottom'), help);
    return pick;
  }
  if (owner !== null) {
    setHtml(el('bottom'), `<div class="card view-only"><span class="unit-info"><span class="dot" style="background:${GRADE_COLOR[card.grade]}"></span>
        <b>${esc(card.name)}</b> · ${card.grade}등급 · ${typeBadgeHtml(state.data, state.slots[selected!]!.defId, true)}</span>
        <span class="view-only-note">${esc(owner)} · 보기만 할 수 있습니다</span></div>`);
    return { unitId: null, recipes: [] };
  }
  const { unitId, recipes } = pick;
  const keyed = recipes.filter(option => option.key);
  const options = keyed.length ? compactRecipes(state, keyed, unitId, 2) : '<span class="card-none">지금 가능 없음 · Q 도우미</span>';
  const shop = items?.shop && unitId !== null && (card.item || shopLive(items.shop)) ? items.shop : null;
  setHtml(el('bottom'), `<div class="card"><button class="unit-info" data-action="unitDetails" title="${esc(card.skillText)}"><span><span class="dot" style="background:${GRADE_COLOR[card.grade]}"></span>
        <b>${esc(card.name)}</b> · ${card.grade}등급 · ${typeBadgeHtml(state.data, state.slots[selected!]!.defId, true)}${card.item ? ` <span class="item-tag" title="${esc(card.item.name)}">${esc(card.item.short)}</span>` : ''}</span>
        <span title="${ATTACK_RANGE_HINT}">공격 ${card.attack}${itemShare(card, 'attack')} · ${card.interval}초마다${itemShare(card, 'speed')} · ${esc(cardRangeText(state.data, card, true))}</span><span class="ui-open" aria-hidden="true">▸</span></button>
        ${options}
        <button data-action="unitDetails">상세(Tab)</button>
        ${shop ? `<button data-action="itemMenu" data-arg="${unitId}" aria-expanded="${items!.open}" class="item-menu">아이템 ▾</button>` : ''}
        ${jigeHtml(state, selected!, unitId, jige)}
        ${storeButton(state, selected!, unitId)}
        ${sellButton(unitId, card.sellPrice, sellArmed)}</div>${shop && items!.open ? itemPopHtml(card, unitId!, shop, isTamedKind(state.data, state.slots[selected!]!.defId)) : ''}`);
  return pick;
}

const OPEN_SVG = '<svg viewBox="0 0 6 8" width="6" height="8" aria-hidden="true" focusable="false"><polygon points="0,0 6,4 0,8" fill="currentColor"/></svg>';

/**
 * Solo left panel. `list` is the next list in the panel's scope; `idleList` (the settings row) shows it with nothing
 * selected. `skillOpen` unfolds the skill text under the head; `showAllOne` the one-short group of 전체.
 */
export interface SoloPanelOpts {
  selected: number | null; list: NextList; idleList: boolean;
  wPick: string | null; hover: string | null; showAllOne: boolean; skillOpen: boolean;
  jige?: number; sellArmed?: boolean; shop?: ShopView | null;
  /** The 붙이기 ▾ list is open over the item line. */
  itemOpen?: boolean;
}

function soloHeadHtml(state: GameState, slot: number, card: UnitCard, skillOpen: boolean): string {
  const defId = state.slots[slot]!.defId;
  const lines = card.skillText ? card.skillText.split(' / ') : [];
  const skill = lines.length
    ? `<button class="skill-line" data-action="skillOpen" aria-expanded="${skillOpen}" title="${esc(card.skillText)}"><span>${esc(lines[0]!)}</span>${OPEN_SVG}</button>`
    : '<span class="skill-line none">특수 능력 없음</span>';
  const head = `<div class="nc-head"><div class="hrow">${unitFaceHtml(defId, card.name, card.grade, true)}<div class="t">`
    + `<div class="l1"><b>${esc(card.name)}</b>${typeBadgeHtml(state.data, defId, true)}<span class="sub">${card.grade}등급${card.big ? ` · ${BIG_TAG_TEXT}` : ''}${card.item?.evolved ? ' · 진화' : ''}</span></div>`
    + `<div class="dimt">공격 ${card.attack} · ${card.interval}초마다</div></div></div>`
    + `<div class="dimt" title="${ATTACK_RANGE_HINT}">사거리 ${attackRangeText(state.data, card.range)}</div>${skill}</div>`;
  return skillOpen && lines.length ? `${head}<ul class="nc-skill">${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : head;
}

const IDLE_HEAD = '<div class="nc-head none"><b>다음 할 일</b><span>W로 맨 위 조합 고르기</span><span>그다음 Z로 조합</span></div>';

/** `online`: Q opens and closes the helper there, so the buttons name Shift+Q and the Q letter is left out. */
export function scopeHtml(list: NextList, selected: boolean, online = false): string {
  const unit = list.scope === 'unit';
  const keyName = online ? 'Shift+Q' : 'Q';
  return `<div class="nc-scope"><button class="scope-btn" data-action="nextScope" data-arg="unit" aria-pressed="${unit}" title="${keyName}"${selected ? '' : ' disabled'}>`
    + `${selected ? `이 유닛 ${list.counts.unit ?? 0}` : '이 유닛'}</button>`
    + `<button class="scope-btn" data-action="nextScope" data-arg="all" aria-pressed="${!unit}" title="${keyName}">전체 ${list.counts.all}</button>${online ? '' : '<span class="scope-q">Q</span>'}</div>`;
}

/** The bottom row: 상세 · 보관 · 판매 with the keys in their titles, or only the second-press sell button of grade 3+. */
function soloActionsHtml(state: GameState, slot: number, unitId: number, price: number, armed: boolean): string {
  if (armed) return `<div class="up-actions"><button data-action="sell" title="S" data-arg="${unitId}" class="armed">한 번 더 누르면 판매 +${price}냥</button></div>`;
  const details = state.data.balance.extendedCombat ? '<button data-action="unitDetails" title="Tab">상세</button>' : '';
  const store = storable(state, slot) ? `<button data-action="store" data-arg="${unitId}" title="${STORE_KEY}">보관</button>` : '';
  return `<div class="up-actions">${details}${store}<button data-action="sell" data-arg="${unitId}" title="S">판매 +${price}냥</button></div>`;
}

export function soloPanelHtml(state: GameState, opts: SoloPanelOpts): string {
  const slot = opts.selected;
  const card = slot === null ? null : unitCard(state, slot);
  const unitId = slot === null ? null : state.slots[slot]?.id ?? null;
  const head = card && slot !== null ? soloHeadHtml(state, slot, card, opts.skillOpen) : IDLE_HEAD;
  if (!card && !opts.idleList) return `<div class="solo-panel">${head}</div>`;
  const listHtml = nextListHtml(state, opts.list, { unitId, wPick: opts.wPick, hover: opts.hover, showAllOne: opts.showAllOne });
  const list = `<div class="nc-list" tabindex="-1" data-scroll-key="${opts.list.scope}:${unitId ?? ''}">${listHtml}</div>`;
  if (!card || slot === null || unitId === null) return `<div class="solo-panel">${head}${scopeHtml(opts.list, false)}${list}</div>`;
  // design ⑦: the row only while a 지게 is held, so the list keeps its three rows at scale 1; R still answers with none
  const jige = (opts.jige ?? 0) >= 1 ? jigeHtml(state, slot, unitId, opts.jige, true) : '';
  const item = itemLineHtml(card, unitId, opts.shop, isTamedKind(state.data, state.slots[slot]!.defId), opts.itemOpen === true);
  return `<div class="solo-panel">${head}${scopeHtml(opts.list, true)}${list}`
    + `${jige ? `<div class="up-jige">${jige}</div>` : ''}${item}${soloActionsHtml(state, slot, unitId, card.sellPrice, opts.sellArmed === true)}</div>`;
}

export function upgradesHtml(state: GameState, wins: WinPlace, heldCoins: number, keys: NumKeyMap): string {
  const items = upgradeRows(state).map(r => {
    const k = keyOf(keys, `upgrade:${r.id}`);
    return '<div class="up-item">'
    + `<div class="up-line">${k === null ? '' : `<span class="upgrade-key">${k}</span> `}${esc(r.label)} <b>${r.level} / ${r.max}</b></div>`
    + `<div class="up-effect">${esc(r.effectText)}</div>`
    + `<button data-action="upgrade" data-arg="${r.id}"${r.affordable ? '' : ' disabled'}>${r.cost === null ? '최대' : `${r.cost}냥`}</button></div>`;
  }).join('');
  const wallet = wins === 'outside' ? `<span class="win-wallet">엽전 <b>${esc(state.coins - heldCoins)}</b></span>` : '';
  return winHeadHtml({ side: 'right', titleHtml: '강화 (E)', extraHtml: wallet, closeLabel: '강화 닫기 (E)' })
    + (wins === 'inside' ? rightBarHtml(state, heldCoins) : '')
    + `<div class="win-body"><p class="upgrade-info">${esc(upgradeInfoText(state))}</p>${items}</div>`;
}
