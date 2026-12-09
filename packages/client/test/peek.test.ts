import { describe, expect, test } from 'vitest';
import { loadGameData, type ClientView, type RowView } from '@dorandi/logic';
import { PEEK_REFUSED_TEXT, peekBandHtml, peekBlocked, peekModel, peekNoticeText } from '../src/online/peek';

const data = loadGameData('stage2');
const danger = data.coop!.danger;

const row = (over: Partial<RowView>): RowView => ({ seat: 1, name: '하나', status: 'alive', connected: true, reconnectTicksLeft: null, count: 0, overLimitTicks: 0, received: false, cause: null, eliminatedTick: null, ...over });

function viewOf(o: { me?: number; watching?: number; rows: RowView[] }): ClientView {
  const me = o.me ?? 1;
  return { me: { seat: me, key: 'k' }, watching: o.watching ?? me, rows: o.rows } as ClientView;
}

const alive = [row({ seat: 1 }), row({ seat: 2, name: 'two' })];

describe('peek model', () => {
  test('peekModel: only a living seat watching another lane', () => {
    expect(peekModel(viewOf({ rows: alive }))).toBeNull();
    expect(peekModel(viewOf({ watching: 2, rows: alive }))).toEqual({ seat: 2, name: 'two' });
    const spirit = [row({ seat: 1, status: 'spirit' }), row({ seat: 2, name: 'two' })];
    expect(peekModel(viewOf({ watching: 2, rows: spirit }))).toBeNull();
  });

  test('peekBlocked: below the danger count false, at it true, spirit false', () => {
    const at = (count: number, status: RowView['status'] = 'alive') => viewOf({ rows: [row({ seat: 1, count, status })] });
    expect(peekBlocked(at(danger - 1), data)).toBe(false);
    expect(peekBlocked(at(danger), data)).toBe(true);
    expect(peekBlocked(at(danger + 5, 'spirit'), data)).toBe(false);
  });

  test('peekNoticeText', () => {
    const v = viewOf({ rows: alive });
    expect(peekNoticeText({ kind: 'peekBack', reason: 'danger', seat: 2 }, v)).toBe('내 고개 잡귀가 많아 돌아왔습니다');
    expect(peekNoticeText({ kind: 'peekBack', reason: 'boss', seat: 2 }, v)).toBe('내 고개에 보스가 나와 돌아왔습니다');
    expect(peekNoticeText({ kind: 'peekBack', reason: 'yeoksin', seat: 2 }, v)).toBe('역신이 내 고개에 들어와 돌아왔습니다');
    expect(peekNoticeText({ kind: 'peekBack', reason: 'fallen', seat: 2 }, v)).toBe('2번 two 고개가 뚫려 돌아왔습니다');
    expect(peekNoticeText({ kind: 'peekRefused' }, v)).toBe(PEEK_REFUSED_TEXT);
  });

  test('peekBandHtml escapes the name and carries the own seat', () => {
    expect(peekBandHtml({ seat: 2, name: '<b>' }, 1)).toBe(
      '<div class="peek-band"><span>2번 &lt;b&gt; 고개 보는 중</span><button data-action="watch" data-arg="1">내 고개로 H</button></div>',
    );
  });
});
