import { useCallback, useEffect, useRef, useState } from 'react';
import type { CharacterCard, ChatMessage, Expression, ScenarioView, SessionView } from '@dsim/shared';
import { api } from './api';
import { Avatar } from './Avatar';
import { setSfxEnabled, sfx } from './sfx';

const FACE: Record<Expression, string> = {
  開心: '😊',
  大笑: '😆',
  害羞: '😳',
  普通: '🙂',
  冷淡: '😐',
  不耐煩: '😒',
  傻眼: '😑',
  生氣: '😠',
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hhmm = (at: number) => new Date(at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });

function usePref(key: string, initial: boolean): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => {
    const raw = localStorage.getItem(key);
    return raw === null ? initial : raw === '1';
  });
  return [
    v,
    (next) => {
      localStorage.setItem(key, next ? '1' : '0');
      setV(next);
    },
  ];
}

/** 好感度走勢小圖。 */
function Trend({ history, win }: { history: number[]; win: number }) {
  const w = 260;
  const h = 70;
  const pts = history.length > 1 ? history : [history[0] ?? 0, history[0] ?? 0];
  const x = (i: number) => (i / (pts.length - 1)) * w;
  const y = (v: number) => h - (v / 100) * h;
  return (
    <svg className="trend" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
      <line x1="0" x2={w} y1={y(win)} y2={y(win)} className="trend-win" />
      <polyline points={pts.map((v, i) => `${x(i)},${y(v)}`).join(' ')} className="trend-line" />
    </svg>
  );
}

export function Chat({ card, scenario, onBack }: { card: CharacterCard; scenario: ScenarioView; onBack: () => void }) {
  const [session, setSession] = useState<SessionView | null>(null);
  /** 目前畫面上顯示到哪些訊息（她的訊息會一則一則冒出來）。 */
  const [visible, setVisible] = useState<ChatMessage[]>([]);
  const [score, setScore] = useState(card.startScore);
  const [pending, setPending] = useState<string | null>(null);
  const [phase, setPhase] = useState<'idle' | 'sent' | 'read' | 'typing' | 'reveal'>('idle');
  const [pop, setPop] = useState<{ delta: number; reason: string; key: number } | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [ending, setEnding] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [showInner, setShowInner] = usePref('pref.inner', true);
  const [showReason, setShowReason] = usePref('pref.reason', true);
  const [sound, setSound] = usePref('pref.sound', true);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busy = phase !== 'idle';

  useEffect(() => setSfxEnabled(sound), [sound]);

  const adopt = useCallback((s: SessionView) => {
    setSession(s);
    setVisible(s.messages);
    setScore(s.score);
    setEnding(s.status !== 'playing');
  }, []);

  useEffect(() => {
    api.session(card.id).then(adopt).catch((err: Error) => setError(err.message));
  }, [card.id, adopt]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [visible, phase, pending]);

  const send = async () => {
    const mine = text.trim();
    if (!mine || busy || !session || session.status !== 'playing') return;
    setText('');
    setError('');
    setPending(mine);
    setPhase('sent');
    sfx.send();
    const started = Date.now();
    // 等模型的時間拿來演「已讀 → 對方輸入中」
    const t1 = setTimeout(() => setPhase((p) => (p === 'sent' ? 'read' : p)), 900);
    const t2 = setTimeout(() => setPhase((p) => (p === 'read' ? 'typing' : p)), 2200);
    try {
      const turn = await api.send(card.id, mine);
      clearTimeout(t1);
      clearTimeout(t2);
      // 回太快也至少演完已讀
      const waited = Date.now() - started;
      if (waited < 1200) await sleep(1200 - waited);
      const s = turn.session;
      const fresh = new Set(turn.newMessageIds);
      const base = s.messages.filter((m) => !fresh.has(m.id));
      const incoming = s.messages.filter((m) => fresh.has(m.id));
      setPending(null);
      setVisible(base);
      setSession(s);
      setPhase('reveal');
      // 先跳加減分
      setScore(s.score);
      setPop({ delta: turn.delta, reason: turn.reason, key: Date.now() });
      if (turn.delta > 0) sfx.up();
      else if (turn.delta < 0) sfx.down();
      const shown = [...base];
      for (const m of incoming) {
        if (m.from === 'her') {
          setPhase('typing');
          await sleep(500 + Math.min(1400, m.text.length * 55));
          setPhase('reveal');
          sfx.receive();
        } else {
          await sleep(900);
        }
        shown.push(m);
        setVisible([...shown]);
      }
      if (s.status !== 'playing') {
        await sleep(700);
        if (s.status === 'blocked') sfx.blocked();
        if (s.status === 'cleared') sfx.clear();
        setEnding(true);
      }
    } catch (err) {
      clearTimeout(t1);
      clearTimeout(t2);
      setPending(null);
      setText(mine);
      setError((err as Error).message);
    } finally {
      setPhase('idle');
      inputRef.current?.focus();
    }
  };

  const restart = async () => {
    setMenu(false);
    setError('');
    try {
      adopt(await api.restart(card.id));
      setPop(null);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const giveUp = async () => {
    setMenu(false);
    if (!window.confirm('確定投降？這場會算失敗。')) return;
    try {
      adopt(await api.surrender(card.id));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const loadReview = async () => {
    setReviewBusy(true);
    try {
      setSession(await api.review(card.id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setReviewBusy(false);
    }
  };

  const status = session?.status ?? 'playing';
  const lastMineId = [...visible].reverse().find((m) => m.from === 'me')?.id;
  const zone = score >= scenario.winScore ? 'hot' : score <= 20 ? 'cold' : 'mid';

  return (
    <div className={`chat ${status}`} style={{ ['--accent' as string]: card.color }}>
      <header className="chat-head">
        <button className="icon-btn" onClick={onBack} aria-label="返回">‹</button>
        <div className="who">
          <Avatar card={card} size={42} />
          <span className="face" title={session?.expression}>{FACE[session?.expression ?? '普通']}</span>
        </div>
        <div className="who-text">
          <b>{card.name}</b>
          <small>{[card.age ? `${card.age} 歲` : '', card.job].filter(Boolean).join('・')}</small>
        </div>
        <button className="icon-btn" onClick={() => setMenu((m) => !m)} aria-label="選單">⋯</button>
        {menu && (
          <div className="menu" onMouseLeave={() => setMenu(false)}>
            <label><input type="checkbox" checked={showReason} onChange={(e) => setShowReason(e.target.checked)} /> 顯示加減分原因</label>
            <label><input type="checkbox" checked={showInner} onChange={(e) => setShowInner(e.target.checked)} /> 顯示她的內心 OS</label>
            <label><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> 音效</label>
            <button onClick={restart}>重新挑戰</button>
            {status === 'playing' && <button className="danger" onClick={giveUp}>我投降</button>}
          </div>
        )}
      </header>

      <div className={`meter ${zone}`}>
        <div className="meter-row">
          <span className="meter-label">好感度</span>
          <span className="meter-num">{score}</span>
          {pop && pop.delta !== 0 && (
            <span key={pop.key} className={`pop ${pop.delta > 0 ? 'up' : 'down'}`}>
              {pop.delta > 0 ? `+${pop.delta}` : pop.delta}
              {showReason && pop.reason ? `　${pop.reason}` : ''}
            </span>
          )}
          {pop && pop.delta === 0 && showReason && pop.reason && (
            <span key={pop.key} className="pop flat">±0　{pop.reason}</span>
          )}
        </div>
        <div className="bar">
          <div className="fill" style={{ width: `${score}%` }} />
          <div className="mark" style={{ left: `${scenario.winScore}%` }}><i>{scenario.winScore}</i></div>
        </div>
        {session?.readyToInvite && status === 'playing' && <p className="ready">好感度達標，開口約她吧！</p>}
        {session?.stuckUntilInvite && <p className="ready">好感度卡住了，試著開口約她看看</p>}
        {showInner && session?.inner && <p className="inner">💭 {session.inner}</p>}
      </div>

      <div className="msgs" ref={listRef}>
        <p className="sys">任務：{scenario.goal}</p>
        {visible.map((m) =>
          m.from === 'system' ? (
            <p key={m.id} className={`sys ${/封鎖/.test(m.text) ? 'blocked' : /^(她還沒答應|好感度卡住了)/.test(m.text) ? 'hint' : ''}`}>{m.text}</p>
          ) : (
            <div key={m.id} className={`line ${m.from}`}>
              {m.from === 'her' && <Avatar card={card} size={34} />}
              <div className="bubble">{m.text}</div>
              <div className="meta">
                {m.from === 'me' && <span className="read">{m.ghosted ? '已讀不回' : '已讀'}</span>}
                <span>{hhmm(m.at)}</span>
                {m.from === 'me' && showReason && typeof m.delta === 'number' && (m.delta !== 0 || m.id === lastMineId) && (
                  <span className={`chip ${m.delta > 0 ? 'up' : m.delta < 0 ? 'down' : ''}`}>
                    {m.delta > 0 ? `+${m.delta}` : m.delta} {m.reason}
                  </span>
                )}
              </div>
            </div>
          ),
        )}
        {pending && (
          <div className="line me">
            <div className="bubble">{pending}</div>
            <div className="meta">{phase !== 'sent' && <span className="read">已讀</span>}</div>
          </div>
        )}
        {phase === 'typing' && (
          <div className="line her">
            <Avatar card={card} size={34} />
            <div className="bubble typing"><i /><i /><i /></div>
          </div>
        )}
      </div>

      {error && <p className="banner error in-chat">{error}</p>}

      {status === 'playing' ? (
        <footer className="composer">
          <textarea
            ref={inputRef}
            rows={1}
            value={text}
            maxLength={300}
            placeholder={busy ? '等她回覆…' : '輸入訊息'}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            autoFocus
          />
          <button className="send" disabled={busy || !text.trim()} onClick={() => void send()}>傳送</button>
        </footer>
      ) : (
        <footer className="composer ended">
          <span>{status === 'cleared' ? '任務完成' : status === 'blocked' ? '你已被封鎖，無法傳送訊息' : '你已投降'}</span>
          <button onClick={() => setEnding(true)}>看結果</button>
          <button className="send" onClick={restart}>重新挑戰</button>
        </footer>
      )}

      {ending && session && status !== 'playing' && (
        <div className={`ending ${status}`} onClick={() => setEnding(false)}>
          <div className="ending-card" onClick={(e) => e.stopPropagation()}>
            <p className="ending-kicker">{status === 'cleared' ? 'STAGE CLEAR' : 'GAME OVER'}</p>
            <h2>{status === 'cleared' ? 'MISSION CLEAR' : status === 'blocked' ? 'BLOCKED' : 'GIVE UP'}</h2>
            <p className="ending-sub">
              {status === 'cleared'
                ? `${card.name} 答應跟你去了！`
                : status === 'blocked'
                  ? `${card.name} 已封鎖你`
                  : '你受不了，自己放下了手機'}
            </p>
            <div className="ending-stats">
              <span>最終好感 <b>{session.score}</b></span>
              <span>共 <b>{session.turns}</b> 句</span>
            </div>
            <Trend history={session.history} win={scenario.winScore} />
            {session.review ? (
              <div className="review">
                {session.review.split('\n').filter(Boolean).map((l, i) => <p key={i}>{l}</p>)}
              </div>
            ) : (
              <button className="wide" disabled={reviewBusy} onClick={() => void loadReview()}>
                {reviewBusy ? '教練講評中…' : '看賽後講評'}
              </button>
            )}
            <div className="row">
              <button onClick={() => setEnding(false)}>看對話</button>
              <button onClick={onBack}>回選角</button>
              <button className="primary" onClick={restart}>重新挑戰</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
