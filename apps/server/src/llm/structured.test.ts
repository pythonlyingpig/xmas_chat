import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { callStructuredLlm } from './structured';
import { ScriptedAdapter, testSettings } from '../test/helpers';
import type { ChatAdapter, ChatRequest, ChatResult, LlmModelInfo } from './types';

const Schema = z.object({ mood: z.string(), score: z.number().int() });

/** Rejects a specific response_format type (like newer LM Studio rejecting json_object). */
class FormatPickyAdapter implements ChatAdapter {
  readonly name = 'picky';
  calls = 0;
  formatsSeen: string[] = [];
  constructor(
    private readonly reject: string,
    private readonly payload: string,
  ) {}
  async chat(req: ChatRequest): Promise<ChatResult> {
    this.calls += 1;
    const type = req.responseFormat?.type ?? 'none';
    this.formatsSeen.push(type);
    if (type === this.reject) {
      throw new Error(`LLM endpoint returned 400: 'response_format.type' must be 'json_schema' or 'text'`);
    }
    return { content: this.payload };
  }
  async streamChat(req: ChatRequest, onDelta: (t: string) => void): Promise<ChatResult> {
    const r = await this.chat(req);
    onDelta(r.content);
    return r;
  }
  async listModels(): Promise<LlmModelInfo[]> {
    return [];
  }
}

/** 前 N 次回 429，之後回正常內容；順便記下送出去的 response_format。 */
class RateLimitedAdapter implements ChatAdapter {
  readonly name = 'rate-limited';
  calls = 0;
  lastFormat: ChatRequest['responseFormat'];
  constructor(
    private failures: number,
    private readonly error: string,
    private readonly payload: string,
  ) {}
  async chat(req: ChatRequest): Promise<ChatResult> {
    this.calls += 1;
    this.lastFormat = req.responseFormat;
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error(this.error);
    }
    return { content: this.payload };
  }
  async streamChat(req: ChatRequest, onDelta: (t: string) => void): Promise<ChatResult> {
    const r = await this.chat(req);
    onDelta(r.content);
    return r;
  }
  async listModels(): Promise<LlmModelInfo[]> {
    return [];
  }
}

const PER_MINUTE = 'LLM endpoint returned 429 Too Many Requests: Quota exceeded ... requests per minute limit exceeded. Please retry in 0.01s.';
const PER_DAY = 'LLM endpoint returned 429 Too Many Requests: Quota exceeded ... requests per day limit exceeded.';

describe('流量上限（429）', () => {
  it('等一下再試，不佔重試次數', async () => {
    const adapter = new RateLimitedAdapter(2, PER_MINUTE, '{"mood":"ok","score":1}');
    const r = await callStructuredLlm(Schema, [{ role: 'user', content: 'x' }], {
      settings: testSettings(),
      task: 't',
      maxRetries: 0,
      adapter,
    });
    expect(r.ok).toBe(true);
    expect(adapter.calls).toBe(3);
  });

  it('等超過預算就放棄，不連續重打', async () => {
    const adapter = new RateLimitedAdapter(99, PER_MINUTE, '{}');
    const r = await callStructuredLlm(Schema, [{ role: 'user', content: 'x' }], {
      settings: testSettings(),
      task: 't',
      maxRetries: 3,
      rateLimitBudgetMs: 1200,
      adapter,
    });
    expect(r.ok).toBe(false);
    expect(adapter.calls).toBeLessThanOrEqual(3);
  });

  it('每日額度用完：不等、只打一次', async () => {
    const adapter = new RateLimitedAdapter(99, PER_DAY, '{}');
    const r = await callStructuredLlm(Schema, [{ role: 'user', content: 'x' }], {
      settings: testSettings(),
      task: 't',
      maxRetries: 3,
      adapter,
    });
    expect(r.ok).toBe(false);
    expect(adapter.calls).toBe(1);
  });
});

describe('送出去的 json_schema', () => {
  it('是不包 $ref／definitions 的純 schema（Gemini 的 OpenAI 相容端點不收包一層的）', async () => {
    const adapter = new RateLimitedAdapter(0, '', '{"mood":"ok","score":1}');
    await callStructuredLlm(Schema, [{ role: 'user', content: 'x' }], {
      settings: testSettings({ structuredMode: 'json_schema' }),
      task: 't',
      schemaName: 'Thing',
      adapter,
    });
    const fmt = adapter.lastFormat as { type: string; json_schema: { name: string; schema: Record<string, unknown> } };
    expect(fmt.type).toBe('json_schema');
    expect(fmt.json_schema.name).toBe('Thing');
    expect(fmt.json_schema.schema.type).toBe('object');
    expect(fmt.json_schema.schema.$ref).toBeUndefined();
    expect(fmt.json_schema.schema.definitions).toBeUndefined();
  });
});

describe('callStructuredLlm', () => {
  it('succeeds after an initial malformed response (retry/repair)', async () => {
    const adapter = new ScriptedAdapter([
      'sorry, here is your answer!', // not JSON
      JSON.stringify({ mood: 'happy', score: 5 }),
    ]);
    const res = await callStructuredLlm(Schema, [{ role: 'user', content: 'task' }], {
      settings: testSettings({ maxRetries: 3 }),
      task: 'unit test',
      adapter,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toEqual({ mood: 'happy', score: 5 });
      expect(res.attempts).toBe(2);
      // A content retry is NOT a format fallback — the mode never downgraded.
      expect(res.requestedMode).toBe(res.finalMode);
    }
    expect(adapter.calls).toBe(2);
  });

  it('fails safely after exhausting retries', async () => {
    const adapter = new ScriptedAdapter(['nope', 'still not json']);
    const res = await callStructuredLlm(Schema, [{ role: 'user', content: 'task' }], {
      settings: testSettings({ maxRetries: 2 }),
      task: 'unit test',
      adapter,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.attempts).toBe(3); // 1 initial + 2 retries
      expect(res.error).toContain('after 3 attempt');
    }
    expect(adapter.calls).toBe(3);
  });

  it('rejects valid JSON that violates the schema', async () => {
    const adapter = new ScriptedAdapter([JSON.stringify({ mood: 'ok', score: 'not-a-number' })]);
    const res = await callStructuredLlm(Schema, [{ role: 'user', content: 't' }], {
      settings: testSettings({ maxRetries: 0 }),
      task: 'unit test',
      adapter,
    });
    expect(res.ok).toBe(false);
    expect(adapter.calls).toBe(1);
  });

  it('auto-downgrades the response_format when the server rejects it', async () => {
    const adapter = new FormatPickyAdapter('json_object', JSON.stringify({ mood: 'happy', score: 5 }));
    const res = await callStructuredLlm(Schema, [{ role: 'user', content: 'task' }], {
      settings: testSettings({ structuredMode: 'json_object', maxRetries: 3 }),
      task: 'unit test',
      adapter,
    });
    expect(res.ok).toBe(true);
    // It tried json_object (rejected), then downgraded to json_schema (accepted)
    // WITHOUT consuming a content retry.
    expect(adapter.formatsSeen).toEqual(['json_object', 'json_schema']);
    if (res.ok) {
      expect(res.attempts).toBe(1);
      // The fallback is reported: requested json_object, ended on json_schema.
      expect(res.requestedMode).toBe('json_object');
      expect(res.finalMode).toBe('json_schema');
    }
  });

  it('never performs regex/partial-JSON salvage (prose with embedded JSON still fails)', async () => {
    const adapter = new ScriptedAdapter([
      'Here you go: {"mood":"happy","score":5} hope that helps!',
    ]);
    const res = await callStructuredLlm(Schema, [{ role: 'user', content: 't' }], {
      settings: testSettings({ maxRetries: 0 }),
      task: 'unit test',
      adapter,
    });
    // Strict JSON.parse fails on prose-wrapped JSON; we do NOT extract it.
    expect(res.ok).toBe(false);
  });

  it('strips maxLength from the json_schema GRAMMAR so strings are never hard-cut mid-word', async () => {
    // Records the response_format it was handed, then returns a valid short answer.
    let seenFormat: unknown;
    const adapter: ChatAdapter = {
      name: 'capture',
      async chat(req) {
        seenFormat = req.responseFormat;
        return { content: JSON.stringify({ bio: 'short' }) };
      },
      async streamChat(req, onDelta) {
        const r = await this.chat(req);
        onDelta(r.content);
        return r;
      },
      async listModels() {
        return [];
      },
    };
    const BioSchema = z.object({ bio: z.string().max(2000) });
    const res = await callStructuredLlm(BioSchema, [{ role: 'user', content: 't' }], {
      settings: testSettings({ structuredMode: 'json_schema', maxRetries: 0 }),
      task: 'unit test',
      adapter,
    });
    expect(res.ok).toBe(true);
    // The grammar handed to the endpoint must carry NO maxLength anywhere.
    const hasMaxLength = (node: unknown): boolean => {
      if (Array.isArray(node)) return node.some(hasMaxLength);
      if (node && typeof node === 'object') {
        return Object.entries(node as Record<string, unknown>).some(([k, v]) => k === 'maxLength' || hasMaxLength(v));
      }
      return false;
    };
    expect(seenFormat).toMatchObject({ type: 'json_schema' });
    expect(hasMaxLength(seenFormat)).toBe(false);
  });

  it('still REJECTS an over-long (looping) string via Zod .max — a runaway is never accepted', async () => {
    const BioSchema = z.object({ bio: z.string().max(10) });
    // The model "loops" and overruns the 10-char cap; with the grammar no longer
    // hard-capping, validation must catch it and fail (rather than silently truncate).
    const adapter = new ScriptedAdapter([JSON.stringify({ bio: 'x'.repeat(500) })]);
    const res = await callStructuredLlm(BioSchema, [{ role: 'user', content: 't' }], {
      settings: testSettings({ structuredMode: 'json_schema', maxRetries: 0 }),
      task: 'unit test',
      adapter,
    });
    expect(res.ok).toBe(false);
  });
});
