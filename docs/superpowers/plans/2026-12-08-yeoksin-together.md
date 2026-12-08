# 역신 분신 단계 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 스테이지 3 협동에서 역신 체력이 30% 이하가 되거나 마감 라운드가 시작되면, 살아 있는 모든 고개에 분신이 동시에 나타나 체력 하나를 같이 깎게 한다. 화면에는 사람별 색 구간 막대와 갈라짐·격파 알림을 띄운다.

**Architecture:** 판 진행은 `packages/logic/src/match/yeoksin.ts`에 분신 단계(`YeoksinState.split`)를 더한다. 공유 체력은 지금처럼 `y.enemy.hp`에 두고, 고개 전투가 끝날 때마다 모든 분신의 hp를 그 값으로 맞춘다. 화면 상태(`YeoksinView`)에 `split`과 좌석별 `damage`를 싣고, 클라이언트는 그것으로 막대, 알림, 징 소리를 만든다. 스테이지 3 인원별 측정 도구를 `packages/sim`에 새로 만들어, 바꾸기 전 기준값을 재고 바꾼 뒤 체력을 다시 맞춘다.

**Tech Stack:** TypeScript, vitest, Phaser(클라이언트), tsx(시뮬레이터 스크립트)

**Spec:** `docs/superpowers/specs/2026-12-08-yeoksin-together-design.md`

## Global Constraints

- 분신 단계는 rule data `coop.splitAt`이 있을 때만 켜진다. 값이 없는 데이터(스테이지 2)는 지금과 한 틱도 다르지 않게 돈다.
- `splitAt`은 **스테이지 3 `coop.json`에만** 넣는다. 처음 값은 `0.3`.
- 판 진행은 결정적이어야 한다. 같은 입력이면 같은 `matchHash`가 나와야 한다.
- 보상(전원 엽전 15·메밀 1, 기여도 1위 엽전 10)은 바꾸지 않는다.
- 유닛이 적을 고르는 순서(`combat.ts`의 `pickTarget`)는 바꾸지 않는다.
- 화면 문구는 한국어. 코드 주석과 커밋 메시지는 영어로 쓰고, 커밋 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`를 단다.
- main에 푸시하지 않는다. 작업 브랜치는 `claude/yeoksin-together`.
- 검사: `npx vitest run --root packages/<pkg>`, `npm run typecheck`.

## Review Focus

1. 분신 단계 중이거나 갈라지는 바로 그 틱에 고개가 탈락하면 → 그 고개의 분신만 사라지고 나머지는 계속 같은 체력을 깎는다. (Task 1 시험 `an eliminated seat's copy leaves`)
2. 한 틱에 체력이 30% 위에서 0 아래로 떨어지면 → 갈라지지 않고 바로 격파한다. (Task 1 시험 `a kill straight through the threshold does not split`)
3. 분신 단계 중 재접속하면 → 처음 받는 전체 화면에 살아 있는 모든 고개의 분신과 `split: true`가 들어 있다. (Task 2 시험 `a full view mid-split`)
4. 분신 단계를 지난 판을 입력 기록으로 다시 돌리면 → 같은 해시가 나온다. (Task 1 시험 `replaying a split match gives the same hash`)
5. 역신이 머물던 고개가 갈라지는 틱에 이미 탈락해 머무는 고개가 없으면 → 살아 있는 모든 고개에 새 분신이 들어간다. (Task 1 시험 `no holding lane`)

---

### Task 1: 판 진행에 분신 단계 넣기

**Files:**
- Modify: `packages/logic/src/types.ts` (`CoopDef`)
- Modify: `packages/logic/src/validate.ts`
- Modify: `packages/logic/src/match/types.ts` (`YeoksinState`, `MatchEvent`)
- Modify: `packages/logic/src/match/yeoksin.ts`
- Modify: `packages/logic/src/match/step.ts` (`laneStep` 내보내기만)
- Test: `packages/logic/test/match-yeoksin-split.test.ts` (새 파일)

**Interfaces:**
- Produces:
  - `CoopDef.splitAt?: number`: 0보다 크고 1보다 작은 값. 최대 체력 대비 갈라지는 기준.
  - `YeoksinState.split: { tick: number; enter: Record<number, number> } | null`: 갈라진 틱과 좌석별 분신 입장 틱. 도는 단계에서는 `null`. 분신 단계에서는 `YeoksinState.seat`가 `null`이다.
  - `MatchEvent`에 `{ type: 'yeoksinSplit'; stage: number; seats: number[] }` 추가. `seats`는 분신이 있는 모든 좌석을 ring 순서로 담는다(머물던 고개 포함).
  - `export function yeoksinCopies(match: MatchState): [seat: number, enemy: Enemy][]` (`yeoksin.ts`): 지금 고개마다 있는 역신(도는 단계면 하나, 분신 단계면 여럿)을 ring 순서로 돌려준다.
  - `export function laneStep(ctx: StepMatchResult, seat: number): LaneStep` (`step.ts`, 지금 있는 함수를 내보내기만 함)

- [ ] **Step 1: 실패하는 시험 쓰기**

`match-yeoksin-split.test.ts`. 준비는 이렇게 한다: `const d3 = structuredClone(loadGameData('stage3')); d3.coop!.splitAt = 0.3;`, `createMatch(d3, 1, seats)`, `jumpToTick(m, roundStartTick(d3, 6)); stepMatch(m, [])`로 첫 역신(stage 1, 시작 좌석 = ring[0])을 들인다. 기존 `match-yeoksin.test.ts`의 `placeUnitForTest`, `stepMatchUntil`, `hitsOn` 패턴을 쓴다.

```ts
test('without splitAt the 역신 keeps touring at 10% hp', () => {
  // stage 2 data (no splitAt): set y.enemy.hp = Math.floor(maxHp * 0.1), step 1 tick
  expect(m.yeoksin!.split).toBeNull();
  expect(r.events.some(e => e.type === 'yeoksinSplit')).toBe(false);
});
test('a 역신 at 30% splits at the end of its lane combat: new copies elsewhere, the holding lane keeps its own', () => {
  // seats [1,2,3]; 역신 in seat 1; set hp = Math.floor(maxHp * 0.3); remember const held = m.yeoksin!.enemy and held.d
  expect(r.events).toContainEqual({ type: 'yeoksinSplit', stage: 1, seats: [1, 2, 3] });
  expect(r.events.filter(e => e.type === 'yeoksinEnter').map(e => (e as { seat: number }).seat)).toEqual([2, 3]);
  expect(m.lanes[1]!.enemies.find(e => e.id === -1)).toBe(held);           // same object, not re-entered
  expect(m.yeoksin).toMatchObject({ seat: null, split: { tick: r.tick } });
  expect(yeoksinCopies(m).map(([s]) => s)).toEqual([1, 2, 3]);
});
test('shared hp: a hit in one lane lowers every copy; credit goes to the lane that hit', () => {
  // after split: units only in lane 2 (fire them as in match-yeoksin.test.ts), step 1 tick
  for (const [, e] of yeoksinCopies(m)) expect(e.hp).toBe(m.yeoksin!.enemy.hp);
  expect(m.seats[2]!.yeoksinDamage[0]).toBe(before - m.yeoksin!.enemy.hp);
  expect(m.seats[1]!.yeoksinDamage[0]).toBe(creditBefore1);
});
test('copies keep walking past one lap and never move on', () => {
  // step stayTicks * 2 ticks after split (hp set to 1e9 on every copy and the pool first)
  expect(yeoksinCopies(m).map(([s]) => s)).toEqual([1, 2, 3]);
  expect(yeoksinCopies(m).find(([s]) => s === 2)![1].d).toBeGreaterThan(laneOf(m).perimeter);
});
test('the deadline round start splits a 역신 still above 30%', () => {
  // jumpToTick to roundStartTick(d3, Y1.deadlineRound) - 1 with the 역신 alive at full hp, step 1 tick
  expect(r.events).toContainEqual(expect.objectContaining({ type: 'yeoksinSplit', stage: 1 }));
});
test('the shared hp reaching 0 kills every copy on that tick, rewards once, names the finishing seat', () => {
  // after split: pool and copies hp = 1, a unit in lane 3 fires
  expect(yeoksinCopies(m)).toEqual([]);
  for (const s of [1, 2]) expect(r.lanes[s]!.events).toContainEqual({ type: 'kill', enemyId: -1 });
  expect(r.events.filter(e => e.type === 'yeoksinKilled')).toEqual([{ type: 'yeoksinKilled', stage: 1, seat: 3, topSeat: expect.any(Number) }]);
  expect(m.lanes[1]!.coins - coins1Before).toBe(15 + (topSeat === 1 ? 10 : 0));
});
test('a kill straight through the threshold does not split', () => {
  // tour, hp = Math.floor(maxHp * 0.3) + 1 and a hit that deals more than that
  expect(r.events.some(e => e.type === 'yeoksinSplit')).toBe(false);
  expect(r.events.some(e => e.type === 'yeoksinKilled')).toBe(true);
});
test("an eliminated seat's copy leaves with a yeoksinLeave; a lone survivor keeps one copy", () => {
  // after split in [1,2,3]: forfeit seats 2 and 3
  expect(yeoksinCopies(m).map(([s]) => s)).toEqual([1]);
});
test('no holding lane: a split with the touring lane just eliminated enters every alive lane', () => {
  // forfeit the holding seat on the deadline round's first tick
  expect(r.events.filter(e => e.type === 'yeoksinEnter').map(e => (e as { seat: number }).seat)).toEqual(aliveSeats);
});
test('a 1-player match splits with no enter event and its copy unchanged', () => {
  expect(r.events.some(e => e.type === 'yeoksinEnter')).toBe(false);
  expect(yeoksinCopies(m)).toHaveLength(1);
});
test('noGate: every copy leaves at the deadline tick', () => {
  // createMatch(d3, 1, [1,2,3], { noGate: true }), split, hp 1e9, run to gateDeadlineTick
  expect(yeoksinCopies(m)).toEqual([]);
  expect(m.yeoksin).toBeNull();
});
test('replaying a split match gives the same hash', () => {
  // run 2 matches with the same seed and inputs through a split; compare matchHash at the end
});
```

`validate` 시험은 `packages/logic/test/data.test.ts`에 하나를 더한다: `splitAt: 0`과 `splitAt: 1`은 오류, `0.3`은 통과.

- [ ] **Step 2: 시험이 실패하는지 확인**

Run: `npx vitest run --root packages/logic test/match-yeoksin-split.test.ts`
Expected: FAIL (`yeoksinCopies` 없음, `split` 없음)

- [ ] **Step 3: `yeoksin.ts`에 분신 단계 구현**

- `yeoksinStep2`: 분신 단계에서는 고개를 옮기지 않고, 탈락한 좌석의 분신을 그 고개에서 빼며 `yeoksinLeave`를 낸다. 도는 단계에서 `splitAt`이 있고 이번 틱이 `roundStartTick(data, deadlineRound)`이면 갈라진다(전투 전).
- `yeoksinPosition`: 분신 단계에서는 각 분신의 `d = perimeter * (tick - split.enter[seat] + 1) / stayTicks`. 바퀴를 넘어도 그대로 둔다(`lane.pointAt`이 감는다). 머물던 고개는 원래 `enterTick`을 그대로 쓴다.
- `yeoksinAfterLane`: 그 고개의 이번 피해로 지금처럼 기여도를 센다(넘친 피해 제외). 분신 단계면 모든 분신의 `hp`를 그 고개 분신의 `hp`로 맞추고, 공유 체력은 `y.enemy.hp`에 둔다. 도는 단계에서 `splitAt`이 있고 `0 < hp <= splitAt * maxHp`면 갈라진다. 체력이 0 이하면 지금 보상을 그대로 주고, 남은 분신을 모두 고개에서 빼며, 각 고개의 `laneStep(ctx, seat).events`에 `{ type: 'kill', enemyId: -stage }`를 넣는다(그 고개의 `resolveKills`가 이미 낸 경우는 빼고). `yeoksinKilled.seat`는 마지막 일격의 고개다.
- 갈라질 때: `split = { tick, enter }`. 머물던 고개(`y.seat`, 살아 있을 때만)는 지금 적 객체를 그대로 두고 `enter[seat] = y.enterTick`을 넣는다. 나머지 살아 있는 좌석에는 ring 순서로 새 `Enemy`(id `-stage`, 같은 `defId`·`hp`·`maxHp`·`round`, `d: 0`, 빈 상태)를 넣고 `yeoksinEnter`(`from: null`, `enterTick: tick`)를 낸다. 마지막에 `yeoksinSplit`을 내고 `y.seat = null`로 둔다.
- `expireMissedYeoksin`: 모든 분신을 빼고 각각 `yeoksinLeave`를 낸다.
- `validate.ts`: `splitAt`이 있으면 `0 < splitAt < 1`이어야 한다.

- [ ] **Step 4: 시험 통과 확인**

Run: `npx vitest run --root packages/logic`
Expected: 새 시험을 포함해 모두 PASS. 기존 `match-yeoksin.test.ts`(스테이지 2)도 그대로 통과.

- [ ] **Step 5: 커밋**

```bash
git add packages/logic
git commit -m "Split the yeoksin into every alive lane below splitAt or at the deadline round"
```

### Task 2: 화면 상태에 분신 단계 싣기

**Files:**
- Modify: `packages/logic/src/match/wire.ts` (`YeoksinView`)
- Modify: `packages/logic/src/match/view.ts` (`yeoksinOf`)
- Test: `packages/logic/test/match-yeoksin-split.test.ts`

**Interfaces:**
- Consumes: Task 1의 `YeoksinState.split`, `yeoksinCopies`
- Produces: `YeoksinView`에 `split: boolean`, `damage: number[]` 추가. `damage`는 길이 6(`MAX_SEAT`), `damage[seat - 1]`이 그 좌석의 이번 역신 기여(`seats[seat].yeoksinDamage[stage - 1]`, 빈 좌석은 0). 분신 단계에서는 `seat`과 `nextSeat`이 `null`이다.

- [ ] **Step 1: 실패하는 시험 쓰기**

```ts
test('the view marks the split, each copy lane gets an enter batch, damage lists each seat', () => {
  // MatchStreamer over a split tick in seats [1,2,3]
  expect(view.yeoksin).toMatchObject({ split: true, seat: null, nextSeat: null });
  expect(view.yeoksin!.damage).toHaveLength(6);
  for (const s of [2, 3]) expect(batches.lanes[s]).toContainEqual(expect.objectContaining({ t: 'enter', id: -1 }));
  expect(batches.lanes[1]!.some(e => e.t === 'enter')).toBe(false);
});
test('a full view mid-split shows a copy in every alive lane', () => {
  // buildFull for seat 2 after the split: its lane and watched lanes list enemy -1, yeoksin.split true
});
test('a kill mid-split sends a kill event to every copy lane', () => {
  for (const s of [1, 2, 3]) expect(batches.lanes[s]).toContainEqual({ t: 'kill', id: -1 });
});
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run --root packages/logic test/match-yeoksin-split.test.ts`, Expected: FAIL (`split` 없음)
- [ ] **Step 3: `yeoksinOf`에 `split`, `damage` 넣기.** 분신의 `enter`와 `kill` 고개 이벤트는 Task 1이 낸 `MatchEvent`와 `laneStep` 이벤트로 이미 나간다. 그대로 흐르는지만 확인한다.
- [ ] **Step 4: 통과 확인** — Run: `npx vitest run --root packages/logic` 그리고 `npx vitest run --root packages/server`, Expected: PASS. 서버 시험에서 `YeoksinView` 모양을 고정한 곳이 깨지면 새 필드를 넣어 고친다.
- [ ] **Step 5: 커밋** — `git commit -m "Send the split flag and each seat's yeoksin damage in the match view"`

### Task 3: 스테이지 3 인원별 역신 측정 도구와 기준값

**Files:**
- Create: `packages/sim/src/stage3/yeoksinRun.ts`
- Create: `packages/sim/scripts/yeoksin-together.ts`
- Modify: `packages/sim/package.json` (`"yeoksin": "tsx scripts/yeoksin-together.ts"`)
- Create: `docs/balance/stage3-yeoksin-together.md`
- Test: `packages/sim/test/yeoksinRun.test.ts`

**Interfaces:**
- Consumes: `EconDriver`(`stage3/econDriver.ts`), `makeBot`·`econPolicy`·`configData`·`STANDARD_CONFIGS`(`stage3/econRun.ts`), Task 1의 `yeoksinSplit` 이벤트
- Produces:
  ```ts
  export interface YeoksinStageRow { stage: number; spawnTick: number | null; splitTick: number | null; killTick: number | null; hpAtGate: number | null }
  export interface YeoksinRunResult {
    seed: number; players: number; difficulty: Difficulty; outcome: TeamOutcome | 'timeout'; endRound: number;
    stages: YeoksinStageRow[]; eliminatedRounds: number[];
  }
  export function yeoksinRun(data: GameData, seed: number, players: number, difficulty: Difficulty, config?: string): YeoksinRunResult
  export function yeoksinTable(results: YeoksinRunResult[]): string
  ```
  `config` 기본값은 `'target-full'`(`STANDARD_CONFIGS`에서 이름으로 찾는다). 좌석은 `1..players`. 관문 판정과 탈락은 켠 채로(`noGate`, `noElimination` 없이) `createMatch(..., { difficulty })`로 돈다. `hpAtGate`는 마감 틱에 역신이 살아 있을 때의 체력이다. `yeoksinTable`은 인원 × 역신 단계마다 관문 통과율, 등장부터 격파까지 평균 초, 실패 판의 평균 남은 체력 비율, 평균 분신 시간(`killTick - splitTick`, 초)을 마크다운 표로 낸다. 인원별 팀 클리어율과 평균 탈락 라운드도 함께 낸다.

- [ ] **Step 1: 실패하는 시험 쓰기**

```ts
test('one 2-player hell run reports every stage it reached and its split time once splitAt is set', () => {
  const d3 = structuredClone(loadGameData('stage3')); d3.coop!.splitAt = 0.3;
  const r = yeoksinRun(d3, 1, 2, 'hell');
  expect(r.players).toBe(2);
  expect(r.stages.map(s => s.stage)).toEqual([1, 2, 3, 4, 5]);
  const killed = r.stages.filter(s => s.killTick !== null);
  for (const s of killed) expect(s.splitTick).not.toBeNull();
});
test('without splitAt no stage has a split tick', () => {
  const r = yeoksinRun(loadGameData('stage3'), 1, 1, 'hell');
  expect(r.stages.every(s => s.splitTick === null)).toBe(true);
});
test('the table has a row per player count and stage', () => {
  expect(yeoksinTable([fakeResult(1), fakeResult(2)])).toContain('| 2 | 5 |');
});
```

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run --root packages/sim test/yeoksinRun.test.ts`, Expected: FAIL (모듈 없음)
- [ ] **Step 3: `yeoksinRun`, `yeoksinTable`, 스크립트 구현.** 스크립트 인자: `--seeds N`(기본 30), `--difficulty hell`(기본), `--players 1,2,3,4,5,6`(기본). 결과 표를 표준 출력에 낸다.
- [ ] **Step 4: 통과 확인** — Run: `npx vitest run --root packages/sim test/yeoksinRun.test.ts`, Expected: PASS
- [ ] **Step 5: 기준값 재기.** `coop.json`에 아직 `splitAt`이 없으니 지금 규칙 그대로다. Run: `npm run yeoksin -w @dorandi/sim -- --seeds 30 --difficulty hell`. 이어서 `--difficulty normal`도 돌린다. 두 표와 돌린 커밋, 시드 수, 걸린 시간을 `docs/balance/stage3-yeoksin-together.md`의 "바꾸기 전" 절에 적는다. 30판이 너무 오래 걸리면 시드 수를 줄이고 그 사실을 적는다.
- [ ] **Step 6: 커밋** — `git commit -m "sim: stage 3 yeoksin pass rates per player count, with the pre-split baseline"`

### Task 4: 클라이언트에 막대·알림·징 소리 넣기

**Files:**
- Modify: `packages/client/src/online/models.ts` (`rowsModel`, `arrivalModel`, 새 함수들)
- Modify: `packages/client/src/online/panels.ts` (위쪽 둘째 줄 아래 막대)
- Modify: `packages/client/src/online/battle.ts` (`watchYeoksin` 연결)
- Modify: `packages/client/src/audio/cues.ts`, `packages/client/src/audio/battle.ts` (`SharedField.split`)
- Modify: `packages/client/src/net/viewState.ts` (역신 hp)
- Modify: `packages/client/src/ui/style.css` (좌석 색 6개, 막대)
- Test: `packages/client/test/online-models.test.ts`, `packages/client/test/audio.test.ts`, `packages/client/test/net.test.ts`

**Interfaces:**
- Consumes: Task 2의 `YeoksinView.split`, `YeoksinView.damage`
- Produces (`online/models.ts`):
  ```ts
  export interface YeoksinBar { stage: number; left: number; parts: { seat: number; name: string; share: number; me: boolean }[] }
  export function yeoksinBarModel(view: ClientView): YeoksinBar | null   // left = hp/maxHp; share = damage[seat-1]/maxHp; parts in seat order, zero shares dropped
  export function noteYeoksin(prev: ClientView | null, next: ClientView, now: number): void
  export function recentKillBar(now: number): YeoksinBar | null           // the last bar before a kill, for 4000 ms
  export function watchYeoksin(net: { view: ClientView | null; on(cb: (e: NetEvent) => void): void }, now?: () => number): void
  ```
  `noteYeoksin`은 `split`이 false에서 true로 바뀌면 알림 `역신이 갈라졌습니다 · 다 같이 때리세요!`를, `gate.kills`가 늘면 알림 `역신 격파 · 다 같이 잡았습니다!`를 지금 `rightNotices`가 읽는 목록에 넣는다. 격파 때는 직전 화면의 막대를 `recentKillBar`로 남긴다.

- [ ] **Step 1: 실패하는 시험 쓰기**

```ts
test('mid-split every alive row carries the current chip and no stay bar', () => {
  const rows = rowsModel(viewWith({ me: 1, rows: [row({}), row({ seat: 2 }), row({ seat: 3, status: 'spirit' })],
    yeoksin: { stage: 1, hp: 30, maxHp: 100, seat: null, enterTick: 0, nextSeat: null, split: true, damage: [40, 30, 0, 0, 0, 0] } }), data);
  expect(rows.filter(r => r.chip === 'current').map(r => r.seat)).toEqual([1, 2]);
  expect(rows.every(r => r.progress === null)).toBe(true);
});
test('arrival mid-split reads 역신 분신이 내 고개에 · 다 같이!', () => {
  expect(arrivalModel(splitView, data)).toMatchObject({ text: '역신 분신이 내 고개에 · 다 같이!', urgent: false });
});
test('the bar splits the lost hp by seat, mine marked, empty shares dropped', () => {
  expect(yeoksinBarModel(splitView)).toEqual({ stage: 1, left: 0.3, parts: [
    { seat: 1, name: expect.any(String), share: 0.4, me: true }, { seat: 2, name: expect.any(String), share: 0.3, me: false },
  ] });
});
test('split and kill each post one notice; the kill keeps the last bar for 4 seconds', () => {
  noteYeoksin(touring, splitView, 0);  expect(rightNotices(0)).toContain('역신이 갈라졌습니다 · 다 같이 때리세요!');
  noteYeoksin(splitView, killedView, 100); expect(rightNotices(100)).toContain('역신 격파 · 다 같이 잡았습니다!');
  expect(recentKillBar(4000)).not.toBeNull(); expect(recentKillBar(4200)).toBeNull();
});
// audio.test.ts
test('the gong rings again when the 역신 splits', () => {
  expect(sharedSounds({ yeoksin: 1, kills: 0, split: false }, { yeoksin: 1, kills: 0, split: true })).toContain('gong');
});
// net.test.ts
test('a split copy in my lane draws the shared hp, not the hp its own lane events left', () => { /* viewToGameState with lane enemy -1 hp 80 and view.yeoksin.hp 30 → enemy hp 30 */ });
```

소리는 `cues.ts`의 `sharedSounds`가 낸다.

- [ ] **Step 2: 실패 확인** — Run: `npx vitest run --root packages/client test/online-models.test.ts test/audio.test.ts test/net.test.ts`, Expected: FAIL
- [ ] **Step 3: 구현.**
  - `panels.ts`는 `yeoksinBarModel(view) ?? recentKillBar(now)`가 있으면 위쪽 둘째 줄 아래에 막대를 그린다. 좌석마다 색 구간, 내 구간은 테두리, 남은 체력은 어두운 칸, 구간 아래에 `1철수 2영희 …`처럼 이름을 붙인다. 좌석 색 6개는 `style.css`에 새로 정한다.
  - `viewState.ts`의 `viewToGameState`는 공유 적(`shared`)의 hp를 `view.yeoksin.hp`로 덮는다. 그래야 다른 고개가 깎은 체력이 내 고개 분신 막대에도 보인다.
  - `cues.ts`의 `SharedField`에 `split: boolean`을 더하고, false에서 true로 바뀌면 `'gong'`을 낸다. `audio/battle.ts`의 `sharedField`에서 `view.yeoksin?.split ?? false`를 채운다.
  - `online/battle.ts`에서 `watchSupport`처럼 `watchYeoksin(net)`을 건다.
- [ ] **Step 4: 통과 확인** — Run: `npx vitest run --root packages/client` 그리고 `npx tsc -p packages/client`, Expected: PASS
- [ ] **Step 5: 화면 확인.** 로컬 서버와 클라이언트를 띄워 스테이지 3 방을 2인으로 연다. 시험용으로 `splitAt`을 켜고 역신 등장 라운드로 건너뛰는 방법이 있으면 그걸 쓴다. 다음을 눈으로 확인하고 스크린샷을 남긴다: 갈라질 때 알림과 징 소리, 양쪽 고개에 분신, 색 구간 막대, 격파가 두 화면에서 같은 순간에 나옴. 건너뛸 방법이 없으면 확인하지 못했다고 보고에 적는다.
- [ ] **Step 6: 커밋** — `git commit -m "Online: per-seat yeoksin bar, split and kill notices, a gong on the split"`

### Task 5: `splitAt` 켜고 체력 다시 맞추기

**Files:**
- Modify: `packages/logic/data/stage3/coop.json` (`"splitAt": 0.3`, 필요하면 `baseHp`, `hpPerExtraPlayer`)
- Modify: `packages/logic/test/match-stage3.test.ts` (고정된 `baseHp`·최대 체력 값)
- Modify: `docs/balance/stage3-yeoksin-together.md`

**Interfaces:**
- Consumes: Task 3의 `npm run yeoksin` 스크립트와 기준값

- [ ] **Step 1: `splitAt: 0.3`만 넣고 측정.** Run: `npm run yeoksin -w @dorandi/sim -- --seeds 30 --difficulty hell`. 표를 문서의 "분신 0.3, 체력 그대로" 절에 적는다.
- [ ] **Step 2: 맞추기.** 지옥 기준으로 아래가 모두 맞을 때까지 `baseHp`(단계별), `hpPerExtraPlayer`, 필요하면 `splitAt`을 고친다. 고칠 때마다 표를 문서에 남긴다.
  - 인원·단계별 관문 통과율이 기준값과 ±5%p 안. 기준값이 0%나 100%인 칸은 등장부터 격파까지 평균 초가 기준값의 ±10% 안.
  - 1~2인 통과율이 기준값보다 2%p 넘게 낮아지지 않음
  - 6인 평균 분신 시간이 6초 이상, 목표 8~15초. 6초보다 짧으면 `splitAt`을 올린다.
  - 인원별 평균 탈락 라운드가 기준값보다 1라운드 넘게 당겨지지 않음
  - 두 값만으로 인원별 차이를 못 맞추면 rule data에 분신 단계 전용 인원별 체력 배율을 더해도 된다. 그러면 Task 1처럼 시험을 먼저 쓴다.
  - 이 기준을 수치로 맞출 수 없으면 멈추고 표를 들고 사용자에게 묻는다. 적을 고르는 순서는 건드리지 않는다.
- [ ] **Step 3: 보통 난이도 확인.** `--difficulty normal`로 한 번 돌려 기준값과 크게 어긋나지 않는지 문서에 적는다.
- [ ] **Step 4: 고정값 시험 고치고 전체 확인.** `match-stage3.test.ts`의 `baseHp` 목록과 `138975` 같은 최대 체력 값을 새 값으로 고친다. Run: `npm run typecheck` 그리고 `npx vitest run --root packages/logic`, `--root packages/sim`, `--root packages/client`, `--root packages/server`, Expected: 모두 PASS
- [ ] **Step 5: 커밋** — `git commit -m "Stage 3: split the yeoksin at 30% and retune its hp per player count"`
