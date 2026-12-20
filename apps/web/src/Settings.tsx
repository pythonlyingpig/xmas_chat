import { useEffect, useState } from 'react';
import type { LlmHealthResult, LlmSettingsUpdate, RedactedLlmSettings } from '@dsim/shared';
import { api } from './api';

const MODES: Array<[string, string]> = [
  ['chat_completions', 'OpenAI 相容（LM Studio / vLLM / llama.cpp / Ollama 的 /v1）'],
  ['ollama', 'Ollama 原生 API'],
  ['lmstudio', 'LM Studio 原生 API'],
  ['koboldcpp', 'KoboldCpp'],
  ['anthropic', 'Anthropic（需要 API key）'],
];

export function Settings({ onBack }: { onBack: () => void }) {
  const [saved, setSaved] = useState<RedactedLlmSettings | null>(null);
  const [form, setForm] = useState<LlmSettingsUpdate>({});
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [test, setTest] = useState<LlmHealthResult | null>(null);

  useEffect(() => {
    api
      .settings()
      .then((s) => {
        setSaved(s);
        setForm({
          baseUrl: s.baseUrl,
          model: s.model,
          endpointMode: s.endpointMode,
          temperature: s.temperature,
          maxTokens: s.maxTokens,
          difficulty: s.difficulty,
          structuredMode: s.structuredMode,
          apiKey: '',
        });
      })
      .catch((err: Error) => setMsg({ ok: false, text: err.message }));
  }, []);

  const set = <K extends keyof LlmSettingsUpdate>(k: K, v: LlmSettingsUpdate[K]) => setForm((f) => ({ ...f, [k]: v }));

  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    setMsg(null);
    try {
      await fn();
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy('');
    }
  };

  if (!saved) return <div className="settings"><p className="banner info">{msg?.text ?? '讀取中…'}</p></div>;

  return (
    <div className="settings">
      <header>
        <button className="ghost-btn" onClick={onBack}>‹ 返回</button>
        <h1>設定</h1>
      </header>
      <section>
        <h2>語言模型連線</h2>
        <p className="hint">瀏覽器不會直接連模型，都是經過你電腦上的遊戲伺服器。</p>
        <label>
          連線方式
          <select value={form.endpointMode} onChange={(e) => set('endpointMode', e.target.value as LlmSettingsUpdate['endpointMode'])}>
            {MODES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
        <label>
          位址（Base URL）
          <input value={form.baseUrl ?? ''} placeholder="http://localhost:1234/v1" onChange={(e) => set('baseUrl', e.target.value)} />
        </label>
        <label>
          API key{saved.apiKeySet ? '（已設定，留空＝不變）' : '（本機模型通常不用填）'}
          <input type="password" value={form.apiKey ?? ''} onChange={(e) => set('apiKey', e.target.value)} />
        </label>
        <label>
          模型名稱
          <div className="row">
            <input list="model-list" value={form.model ?? ''} onChange={(e) => set('model', e.target.value)} />
            <button
              disabled={!!busy}
              onClick={() =>
                run('models', async () => {
                  const r = await api.listModels(form);
                  if (!r.ok) throw new Error(r.error ?? '列不出模型');
                  setModels(r.models.map((m) => m.id));
                  setMsg({ ok: true, text: `找到 ${r.models.length} 個模型，點輸入框可選。` });
                })
              }
            >
              列出模型
            </button>
          </div>
          <datalist id="model-list">{models.map((m) => <option key={m} value={m} />)}</datalist>
        </label>
        <div className="row">
          <label>
            溫度
            <input type="number" step="0.1" min="0" max="2" value={form.temperature ?? 0.8} onChange={(e) => set('temperature', Number(e.target.value))} />
          </label>
          <label>
            最大輸出 token
            <input type="number" step="128" min="256" value={form.maxTokens ?? 2048} onChange={(e) => set('maxTokens', Number(e.target.value))} />
          </label>
        </div>
        <label>
          JSON 輸出方式（模型一直出錯時往下換）
          <select value={form.structuredMode} onChange={(e) => set('structuredMode', e.target.value as LlmSettingsUpdate['structuredMode'])}>
            <option value="json_schema">json_schema（最嚴格，預設）</option>
            <option value="json_object">json_object</option>
            <option value="prompt_only">只靠提示詞</option>
          </select>
        </label>
      </section>
      <section>
        <h2>遊戲</h2>
        <label>
          難度
          <select value={form.difficulty} onChange={(e) => set('difficulty', e.target.value as LlmSettingsUpdate['difficulty'])}>
            <option value="gentle">溫柔（加分多、扣分少）</option>
            <option value="normal">普通</option>
            <option value="harsh">嚴格（加分少、扣分多）</option>
          </select>
        </label>
      </section>
      <div className="row actions">
        <button
          disabled={!!busy}
          onClick={() =>
            run('test', async () => {
              setTest(null);
              setTest(await api.testSettings(form));
            })
          }
        >
          {busy === 'test' ? '測試中…' : '測試連線'}
        </button>
        <button
          className="primary"
          disabled={!!busy}
          onClick={() =>
            run('save', async () => {
              setSaved(await api.saveSettings(form));
              set('apiKey', '');
              setMsg({ ok: true, text: '已儲存。' });
            })
          }
        >
          儲存
        </button>
      </div>
      {test && (
        <p className={`banner ${test.ok ? 'info' : 'error'}`}>
          {test.ok ? `連線成功（${test.latencyMs} ms）　模型回：${test.sample}` : `連線失敗：${test.message}`}
        </p>
      )}
      {msg && <p className={`banner ${msg.ok ? 'info' : 'error'}`}>{msg.text}</p>}
    </div>
  );
}
