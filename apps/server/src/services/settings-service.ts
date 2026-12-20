import fs from 'node:fs';
import {
  LlmSettingsSchema,
  type LlmSettings,
  type LlmSettingsUpdate,
  type RedactedLlmSettings,
} from '@dsim/shared';
import { config } from '../config';

/**
 * LLM 設定存在 data/settings.json。第一次啟動時用 .env 的值當初始設定，
 * 之後在網頁的設定頁改（.env 不會再蓋過去；要重來就刪掉 settings.json）。
 */
interface Stored {
  llm: LlmSettings;
  configured: boolean;
}

let cache: Stored | null = null;

function load(): Stored {
  if (cache) return cache;
  try {
    const raw = JSON.parse(fs.readFileSync(config.settingsPath, 'utf8')) as { llm?: unknown; configured?: unknown };
    const parsed = LlmSettingsSchema.safeParse(raw.llm);
    if (parsed.success) {
      cache = { llm: parsed.data, configured: raw.configured === true };
      return cache;
    }
  } catch {
    // 沒有檔案或壞掉 → 用 .env 的初始值
  }
  cache = { llm: config.llmDefaults, configured: config.llmConfiguredFromEnvironment };
  save(cache);
  return cache;
}

function save(next: Stored): void {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const tmp = `${config.settingsPath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, config.settingsPath);
  cache = next;
}

/** 伺服器內部用（含 API key）。 */
export function getLlmSettings(): LlmSettings {
  return load().llm;
}

export function isLlmConfigured(): boolean {
  const s = load();
  return s.configured && s.llm.baseUrl.trim().length > 0;
}

const CONNECTION_KEYS: ReadonlyArray<keyof LlmSettingsUpdate> = ['baseUrl', 'apiKey', 'model', 'endpointMode'];

/** 更新設定。API key 留空 = 保留原本的（網頁永遠拿不到 key）。 */
export function updateLlmSettings(update: LlmSettingsUpdate): LlmSettings {
  const current = load();
  const next = { ...current.llm, ...update };
  if (update.apiKey === undefined || update.apiKey === '') next.apiKey = current.llm.apiKey;
  if (update.roleOverrides) {
    const roles = { ...update.roleOverrides };
    for (const role of ['evaluator', 'vision'] as const) {
      const incoming = roles[role];
      if (incoming && !incoming.apiKey) roles[role] = { ...incoming, apiKey: current.llm.roleOverrides[role].apiKey };
    }
    next.roleOverrides = roles;
  }
  const merged = LlmSettingsSchema.parse(next);
  const touchedConnection = CONNECTION_KEYS.some((k) => Object.prototype.hasOwnProperty.call(update, k));
  save({ llm: merged, configured: current.configured || touchedConnection });
  return merged;
}

/** 給瀏覽器的版本：所有 API key 都清空，只告訴它「有沒有設」。 */
export function getRedactedLlmSettings(): RedactedLlmSettings {
  const s = getLlmSettings();
  return {
    ...s,
    apiKey: '',
    apiKeySet: s.apiKey.length > 0,
    configured: isLlmConfigured(),
    roleOverrides: {
      evaluator: { ...s.roleOverrides.evaluator, apiKey: '' },
      vision: { ...s.roleOverrides.vision, apiKey: '' },
    },
    roleApiKeySet: {
      evaluator: s.roleOverrides.evaluator.apiKey.length > 0,
      vision: s.roleOverrides.vision.apiKey.length > 0,
    },
  };
}
