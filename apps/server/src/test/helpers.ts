import { LlmSettingsSchema, type LlmSettings } from '@dsim/shared';
import type { ChatAdapter, ChatRequest, ChatResult, LlmModelInfo } from '../llm/types';

export function testSettings(overrides: Partial<LlmSettings> = {}): LlmSettings {
  return LlmSettingsSchema.parse({ model: 'test-model', ...overrides });
}

/** 照劇本依序回應的假模型（最後一個回應會重複）。 */
export class ScriptedAdapter implements ChatAdapter {
  readonly name = 'scripted';
  calls = 0;
  requests: ChatRequest[] = [];
  constructor(private readonly responses: string[]) {}

  async chat(req: ChatRequest): Promise<ChatResult> {
    const idx = Math.min(this.calls, this.responses.length - 1);
    this.calls += 1;
    this.requests.push(req);
    return { content: this.responses[idx] ?? '' };
  }

  async streamChat(req: ChatRequest, onDelta: (t: string) => void): Promise<ChatResult> {
    const result = await this.chat(req);
    onDelta(result.content);
    return result;
  }

  async listModels(): Promise<LlmModelInfo[]> {
    return [];
  }
}
