import type { FastifyInstance } from 'fastify';
import { LlmSettingsSchema, LlmSettingsUpdateSchema } from '@dsim/shared';
import { parseInput } from '../lib/validate';
import { getLlmSettings, getRedactedLlmSettings, updateLlmSettings } from '../services/settings-service';
import { runHealthCheck } from '../llm/health';
import { getAdapter } from '../llm/provider';
import { describeLlmError } from '../llm/errors';

export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/settings', async () => getRedactedLlmSettings());

  app.patch('/settings', async (req) => {
    updateLlmSettings(parseInput(LlmSettingsUpdateSchema, req.body));
    return getRedactedLlmSettings();
  });

  // 用「目前設定＋表單上還沒存的值」試連線（不存檔）。key 留空 = 用已存的。
  const dryRunSettings = (body: unknown) => {
    const current = getLlmSettings();
    const patch = body ? parseInput(LlmSettingsUpdateSchema, body) : {};
    return LlmSettingsSchema.parse({
      ...current,
      ...patch,
      apiKey: patch.apiKey && patch.apiKey.length > 0 ? patch.apiKey : current.apiKey,
    });
  };

  app.post('/settings/test', async (req) => runHealthCheck(dryRunSettings(req.body)));

  app.post('/settings/models', async (req) => {
    const dry = dryRunSettings(req.body);
    try {
      const models = await getAdapter(dry).listModels(AbortSignal.timeout(10_000));
      return { ok: true, models };
    } catch (err) {
      return { ok: false, models: [], error: describeLlmError(err, dry.baseUrl) };
    }
  });
}
