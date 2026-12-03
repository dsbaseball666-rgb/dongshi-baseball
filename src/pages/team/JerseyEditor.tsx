import { useState } from 'react';
import type { Player, Tournament } from '../../types';
import { useTask } from '../../store/DemoStore';
import { JERSEY_COLORS, JERSEY_NUMBERS, jerseyOrder, jerseysOf, type JerseyColor } from '../../sources/team';
import { ActionFeedback, Card } from '../../components/UI';

const GRADE_ORDER = ['九', '八', '七'];
const gradeRank = (p?: Player) => {
  const i = GRADE_ORDER.findIndex((g) => p?.grade.includes(g));
  return i < 0 ? 9 : i;
};

/**
 * 自動產生某一套球衣（紅／白）的號碼：已經有號碼的不動；沒有的先沿用這位球員最近一場比賽「同顏色」球衣的號碼，
 * 再來用這場另一套球衣的號碼（都要沒被別人用），剩下的依年級（九→七）給還沒人用的最小號碼（1～99，最後才用 0、00）。
 */
export function autoJerseys(t: Tournament, current: Record<string, string>, all: Tournament[], players: Player[], color: JerseyColor = 'red', other: Record<string, string> = {}): Record<string, string> {
  const out = { ...current };
  const used = new Set(Object.values(out).filter(Boolean));
  const need = t.playerIds.filter((id) => !out[id]);
  // 比這場早（或同一天）的賽事，越近的越優先
  const previous = all.filter((x) => x.id !== t.id && x.startDate <= t.startDate).sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
  need.forEach((id) => {
    const last = previous.map((x) => jerseysOf(x, color)[id]).find(Boolean);
    const tries = [last, other[id]];
    const no = tries.find((n) => n && !used.has(n));
    if (no) {
      out[id] = no;
      used.add(no);
    }
  });
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const rest = need.filter((id) => !out[id]).sort((a, b) => gradeRank(byId[a]) - gradeRank(byId[b]) || (byId[a]?.name ?? '').localeCompare(byId[b]?.name ?? '', 'zh-TW'));
  const order = [...JERSEY_NUMBERS.slice(2), '0', '00'];
  rest.forEach((id) => {
    const no = order.find((n) => !used.has(n));
    if (no) {
      out[id] = no;
      used.add(no);
    }
  });
  return out;
}

export function JerseyEditor({ t, all, players, names, save, onDone }: {
  t: Tournament;
  all: Tournament[];
  players: Player[];
  names: Record<string, string>;
  save: (sets: { jerseys: Record<string, string>; jerseysWhite: Record<string, string> }) => Promise<unknown>;
  onDone: () => void;
}) {
  const task = useTask();
  const [color, setColor] = useState<JerseyColor>('red');
  const [maps, setMaps] = useState<Record<JerseyColor, Record<string, string>>>(() => ({ red: { ...jerseysOf(t, 'red') }, white: { ...jerseysOf(t, 'white') } }));
  const map = maps[color];
  const otherColor: JerseyColor = color === 'red' ? 'white' : 'red';
  const label = JERSEY_COLORS.find((c) => c.id === color)!.label;
  const otherLabel = JERSEY_COLORS.find((c) => c.id === otherColor)!.label;
  const setMap = (fn: (m: Record<string, string>) => Record<string, string>) => setMaps((all) => ({ ...all, [color]: fn(all[color]) }));
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const ownerOf = (no: string) => Object.keys(map).find((id) => map[id] === no);
  // 打開時排一次（有號碼的依號碼，沒號碼的依年級排後面）；選號碼時列表不會跳動
  const [rows] = useState(() => t.playerIds.slice().sort((a, b) => {
    const na = t.jerseys?.[a] || t.jerseysWhite?.[a], nb = t.jerseys?.[b] || t.jerseysWhite?.[b];
    if (na && nb) return jerseyOrder(na) - jerseyOrder(nb);
    if (na || nb) return na ? -1 : 1;
    return gradeRank(byId[a]) - gradeRank(byId[b]);
  }));
  const doneOf = (c: JerseyColor) => t.playerIds.filter((id) => maps[c][id]).length;

  return (
    <Card title="👕 安排球衣號碼" className="jersey-editor">
      <p className="muted small">
        紅色、白色兩套球衣的號碼分開安排，可以不一樣。號碼只用在這場賽事，平常的頁面不會出現。同一套球衣裡每個號碼只能給一位球員，已經被選走的號碼會標出是誰。
      </p>
      <div className="tabs jersey-colors" role="tablist">
        {JERSEY_COLORS.map((c) => (
          <button key={c.id} type="button" role="tab" aria-selected={color === c.id} className={`tab ${color === c.id ? 'active' : ''}`} onClick={() => setColor(c.id)}>
            {c.icon} {c.label}（{doneOf(c.id)} / {t.playerIds.length}）
          </button>
        ))}
      </div>
      <div className="check-tools">
        <button type="button" className="btn btn-sm btn-primary" onClick={() => setMap((m) => autoJerseys(t, m, all, players, color, maps[otherColor]))}>
          ⚡ 自動產生{label}號碼（沒號碼的才會產生）
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={doneOf(otherColor) === 0}
          onClick={() => window.confirm(`把${otherLabel}的號碼整份抄到${label}？${label}現在的號碼會被換掉。`) && setMap(() => ({ ...maps[otherColor] }))}
        >
          📋 照抄{otherLabel}的號碼
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => window.confirm(`清除這場賽事${label}全部的號碼？`) && setMap(() => ({}))}>
          清除{label}號碼
        </button>
      </div>
      <div className="jersey-list">
        {rows.map((id) => {
          const p = byId[id];
          return (
            <label key={id} className={`jersey-row jersey-${color} ${map[id] ? 'has-no' : ''}`}>
              <select value={map[id] ?? ''} onChange={(e) => setMap((m) => ({ ...m, [id]: e.target.value }))} aria-label={`${names[id] ?? p?.name ?? ''} 的${label}號碼`}>
                <option value="">— 號碼</option>
                {JERSEY_NUMBERS.map((no) => {
                  const owner = ownerOf(no);
                  const other = owner && owner !== id;
                  return (
                    <option key={no} value={no} disabled={!!other}>
                      {no}
                      {other ? `（${names[owner] ?? byId[owner]?.name ?? ''}）` : ''}
                    </option>
                  );
                })}
              </select>
              <span className="jersey-name">
                <strong>{names[id] ?? p?.name ?? '（已刪除的球員）'}</strong>
                {p && (
                  <span className="muted small">
                    {' '}
                    {[p.grade, p.position].filter(Boolean).join('・')}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
      <ActionFeedback action={task} />
      <div className="form-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={task.pending}
          onClick={async () => {
            const r = await task.run(() => save({ jerseys: maps.red, jerseysWhite: maps.white }), '已儲存紅、白兩套球衣號碼。');
            if (r.ok) onDone();
          }}
        >
          💾 儲存兩套號碼
        </button>
        <button type="button" className="btn btn-ghost" onClick={onDone} disabled={task.pending}>
          取消
        </button>
      </div>
    </Card>
  );
}
