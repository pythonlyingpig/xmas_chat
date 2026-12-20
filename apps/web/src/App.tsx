import { useCallback, useEffect, useState } from 'react';
import type { ChallengeOverview, CharacterCard } from '@dsim/shared';
import { api } from './api';
import { Chat } from './Chat';
import { Settings } from './Settings';
import { Avatar } from './Avatar';

type View = { name: 'home' } | { name: 'chat'; id: string } | { name: 'settings' };

const STATUS_LABEL: Record<string, string> = {
  playing: '進行中',
  cleared: '已約成功',
  blocked: '被封鎖',
  surrendered: '已投降',
};

export function App() {
  const [view, setView] = useState<View>({ name: 'home' });
  const [data, setData] = useState<ChallengeOverview | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const reload = useCallback(async () => {
    try {
      setData(await api.overview());
      setError('');
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    if (view.name === 'home') void reload();
  }, [view, reload]);

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    setNotice('');
    try {
      if (!/\.md$/i.test(file.name)) throw new Error('請選 .md 檔。');
      const { id } = await api.importCharacter(file.name, await file.text());
      setNotice(`已匯入角色「${id}」`);
      await reload();
    } catch (err) {
      setNotice(`匯入失敗：${(err as Error).message}`);
    }
  };

  const onDelete = async (c: CharacterCard) => {
    if (!window.confirm(`刪除角色「${c.name}」？（會刪掉 characters 資料夾裡的檔案）`)) return;
    try {
      await api.deleteCharacter(c.id);
      await reload();
    } catch (err) {
      setNotice((err as Error).message);
    }
  };

  if (view.name === 'settings') return <Settings onBack={() => setView({ name: 'home' })} />;

  if (view.name === 'chat' && data) {
    const card = data.characters.find((c) => c.id === view.id);
    if (card) return <Chat card={card} scenario={data.scenario} onBack={() => setView({ name: 'home' })} />;
  }

  return (
    <div className="home">
      <div className="snow" aria-hidden />
      <header className="home-head">
        <button className="ghost-btn" onClick={() => setView({ name: 'settings' })} title="模型連線設定">
          ⚙ 設定
        </button>
        <p className="kicker">CHAT CHALLENGE</p>
        <h1>{data?.scenario.title ?? '耶誕聊天挑戰'}</h1>
        <p className="goal">
          任務：<b>{data?.scenario.goal ?? '…'}</b>
        </p>
        <div className="rules">
          <span className="rule bad">好感度歸零＝封鎖出局</span>
          <span className="rule good">破 {data?.scenario.winScore ?? 80} 再開口邀約＝成功約出</span>
        </div>
      </header>

      {error && <p className="banner error">{error}</p>}
      {data && !data.llmConfigured && (
        <p className="banner warn">
          還沒設定語言模型，角色不會回話。
          <button className="link" onClick={() => setView({ name: 'settings' })}>
            前往設定
          </button>
        </p>
      )}

      <main className="cards">
        {data?.characters.map((c, i) => (
          <article
            key={c.id}
            className={`card ${c.status ?? ''}`}
            style={{ ['--accent' as string]: c.color }}
            onClick={() => setView({ name: 'chat', id: c.id })}
          >
            <span className="stage">{c.builtin ? `STAGE ${i + 1}` : '自訂角色'}</span>
            {c.status && <span className={`badge ${c.status}`}>{STATUS_LABEL[c.status]}</span>}
            <div className="portrait">
              <Avatar card={c} size={132} />
            </div>
            <h2>
              {c.name}
              {c.age ? <small>{c.age}</small> : null}
            </h2>
            {c.job && <p className="job">{c.job}</p>}
            <div className="bio">
              {c.intro.split('\n').filter(Boolean).map((l) => <p key={l}>{l}</p>)}
            </div>
            <div className="card-foot">
              <span className="stars" title={`挑戰難度 ${c.difficulty}/5`}>
                <em>難度</em>
                {'★'.repeat(c.difficulty)}
                <i>{'★'.repeat(5 - c.difficulty)}</i>
              </span>
              <span className="go">{c.status === 'playing' ? `繼續（${c.score}）` : c.status ? '再挑戰' : '開始挑戰'} ›</span>
            </div>
            {!c.builtin && (
              <button
                className="del"
                title="刪除這個自訂角色"
                onClick={(e) => {
                  e.stopPropagation();
                  void onDelete(c);
                }}
              >
                ✕
              </button>
            )}
          </article>
        ))}
        <label className="card add">
          <input type="file" accept=".md,text/markdown" hidden onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ''; }} />
          <div className="plus">＋</div>
          <h2>匯入你的角色</h2>
          <p className="intro">
            選一個 .md 檔，或直接把檔案放進 <code>characters/</code> 資料夾再重新整理。
          </p>
          <a className="link" href="/api/character-template" download="我的角色.md" onClick={(e) => e.stopPropagation()}>
            下載角色範本
          </a>
        </label>
      </main>

      {notice && <p className="banner info">{notice}</p>}
      {data?.problems.map((p) => (
        <p key={p} className="banner warn">
          角色檔有問題　{p}
        </p>
      ))}
      <footer className="home-foot">角色與對話都由你自己電腦上的語言模型產生，內容純屬虛構。</footer>
    </div>
  );
}
