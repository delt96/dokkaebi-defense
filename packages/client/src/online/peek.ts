import type { ClientView, GameData, NoticeMsg } from '@dorandi/logic';
import { esc } from '../ui/dom';

export const PEEK_REFUSED_TEXT = '내 고개 잡귀가 많아 볼 수 없습니다';

const BACK_TEXT = {
  danger: '내 고개 잡귀가 많아 돌아왔습니다',
  boss: '내 고개에 보스가 나와 돌아왔습니다',
  yeoksin: '역신이 내 고개에 들어와 돌아왔습니다',
} as const;

const ownRow = (view: ClientView) => view.rows.find(r => r.seat === view.me.seat);

export function peekModel(view: ClientView): { seat: number; name: string } | null {
  if (ownRow(view)?.status !== 'alive' || view.watching === view.me.seat) return null;
  const row = view.rows.find(r => r.seat === view.watching);
  return { seat: view.watching, name: row?.name ?? '' };
}

export function peekBlocked(view: ClientView, data: GameData): boolean {
  const own = ownRow(view);
  return own?.status === 'alive' && own.count >= data.coop!.danger;
}

export function peekNoticeText(msg: Extract<NoticeMsg, { kind: 'peekBack' | 'peekRefused' }>, view: ClientView): string {
  if (msg.kind === 'peekRefused') return PEEK_REFUSED_TEXT;
  if (msg.reason !== 'fallen') return BACK_TEXT[msg.reason];
  const name = view.rows.find(r => r.seat === msg.seat)?.name ?? '';
  return `${msg.seat}번 ${name} 고개가 뚫려 돌아왔습니다`;
}

export function peekBandHtml(m: { seat: number; name: string }, me: number): string {
  return `<div class="peek-band"><span>${m.seat}번 ${esc(m.name)} 고개 보는 중</span><button data-action="watch" data-arg="${me}">내 고개로 H</button></div>`;
}
