import {
  APP_REQUEST_HEADER,
  type ChallengeOverview,
  type LlmHealthResult,
  type LlmModelInfo,
  type LlmSettingsUpdate,
  type RedactedLlmSettings,
  type SessionView,
  type TurnResult,
} from '@dsim/shared';

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { [APP_REQUEST_HEADER]: '1' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`/api${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error('連不到遊戲伺服器，確認 run.sh 還開著。');
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* 不是 JSON */
  }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error ?? `伺服器回應 ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

const id = (s: string) => encodeURIComponent(s);

export const api = {
  overview: () => request<ChallengeOverview>('GET', '/challenge'),
  session: (c: string) => request<SessionView>('GET', `/sessions/${id(c)}`),
  restart: (c: string) => request<SessionView>('POST', `/sessions/${id(c)}/restart`, {}),
  send: (c: string, text: string) => request<TurnResult>('POST', `/sessions/${id(c)}/message`, { text }),
  surrender: (c: string) => request<SessionView>('POST', `/sessions/${id(c)}/surrender`, {}),
  review: (c: string) => request<SessionView>('POST', `/sessions/${id(c)}/review`, {}),
  importCharacter: (filename: string, content: string) =>
    request<{ id: string }>('POST', '/characters/import', { filename, content }),
  deleteCharacter: (c: string) => request<{ ok: true }>('DELETE', `/characters/${id(c)}`),
  settings: () => request<RedactedLlmSettings>('GET', '/settings'),
  saveSettings: (patch: LlmSettingsUpdate) => request<RedactedLlmSettings>('PATCH', '/settings', patch),
  testSettings: (patch: LlmSettingsUpdate) => request<LlmHealthResult>('POST', '/settings/test', patch),
  listModels: (patch: LlmSettingsUpdate) =>
    request<{ ok: boolean; models: LlmModelInfo[]; error?: string }>('POST', '/settings/models', patch),
};
