import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ChallengeOverview, CharacterCard } from '@dsim/shared';
import { config } from '../config';
import { badRequest, notFound } from '../lib/errors';
import { parseInput } from '../lib/validate';
import { withKeyedLock } from '../lib/keyed-lock';
import { isLlmConfigured } from '../services/settings-service';
import { deleteCharacter, getCharacter, importCharacter, loadCharacters, MAX_CHARACTER_BYTES, sanitizeId } from '../challenge/characters';
import { loadScenario } from '../challenge/content';
import { deleteSession, loadSession, startSession, toView } from '../challenge/sessions';
import { getOrStart, MAX_PLAYER_CHARS, playTurn, surrender, writeReview } from '../challenge/engine';

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export async function challengeRoutes(app: FastifyInstance): Promise<void> {
  const need = (id: string) => {
    const c = getCharacter(id);
    if (!c) throw notFound('找不到這個角色（檔案可能被移走了）。');
    return c;
  };

  app.get('/challenge', async (): Promise<ChallengeOverview> => {
    const scenario = loadScenario();
    const { characters, problems } = loadCharacters();
    const cards: CharacterCard[] = characters.map((c) => {
      const s = loadSession(c.id);
      return {
        id: c.id,
        name: c.name,
        age: c.age,
        job: c.job,
        intro: c.intro,
        difficulty: c.difficulty,
        color: c.color,
        emoji: c.emoji,
        avatar: c.avatarFile ? `/api/characters/${encodeURIComponent(c.id)}/avatar` : null,
        startScore: c.startScore,
        builtin: c.builtin,
        status: s?.status ?? null,
        score: s?.score ?? null,
        turns: s?.turns ?? 0,
      };
    });
    return {
      scenario: { title: scenario.title, goal: scenario.goal, winScore: scenario.winScore, intro: scenario.intro },
      characters: cards,
      llmConfigured: isLlmConfigured(),
      problems,
    };
  });

  // 角色範本（首頁的「下載角色範本」）
  app.get('/character-template', async (_req, reply) => {
    const file = path.join(config.charactersDir, '_範本.md');
    if (!fs.existsSync(file)) throw notFound('找不到範本檔。');
    reply.header('Content-Type', 'text/markdown; charset=utf-8');
    return reply.send(fs.readFileSync(file, 'utf8'));
  });

  app.get<{ Params: { id: string } }>('/characters/:id/avatar', async (req, reply) => {
    const c = need(req.params.id);
    if (!c.avatarFile) throw notFound('沒有頭像。');
    const file = path.join(config.charactersDir, c.avatarFile);
    reply.header('Content-Type', MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
    reply.header('Cache-Control', 'no-cache');
    return reply.send(fs.createReadStream(file));
  });

  const ImportBody = z.object({ filename: z.string().min(1).max(120), content: z.string().min(1).max(MAX_CHARACTER_BYTES) });
  app.post('/characters/import', async (req) => {
    const body = parseInput(ImportBody, req.body);
    if (!/\.md$/i.test(body.filename)) throw badRequest('請選 .md 檔。');
    try {
      return { id: importCharacter(body.filename, body.content) };
    } catch (err) {
      throw badRequest((err as Error).message);
    }
  });

  app.delete<{ Params: { id: string } }>('/characters/:id', async (req) => {
    try {
      deleteCharacter(req.params.id);
    } catch (err) {
      throw badRequest((err as Error).message);
    }
    deleteSession(sanitizeId(req.params.id));
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>('/sessions/:id', async (req) => {
    const c = need(req.params.id);
    return toView(getOrStart(c), loadScenario().winScore);
  });

  // 重新挑戰：丟掉舊對話、從開場白重來
  app.post<{ Params: { id: string } }>('/sessions/:id/restart', async (req) => {
    const c = need(req.params.id);
    return withKeyedLock(c.id, async () => toView(startSession(c), loadScenario().winScore));
  });

  const MessageBody = z.object({ text: z.string().min(1).max(MAX_PLAYER_CHARS * 2) });
  app.post<{ Params: { id: string } }>('/sessions/:id/message', async (req) => {
    const c = need(req.params.id);
    const { text } = parseInput(MessageBody, req.body);
    return withKeyedLock(c.id, () => playTurn(c, text, (m) => req.log.warn(m)));
  });

  app.post<{ Params: { id: string } }>('/sessions/:id/surrender', async (req) => {
    const c = need(req.params.id);
    return withKeyedLock(c.id, async () => toView(surrender(c), loadScenario().winScore));
  });

  app.post<{ Params: { id: string } }>('/sessions/:id/review', async (req) => {
    const c = need(req.params.id);
    return withKeyedLock(`${c.id}:review`, async () => toView(await writeReview(c), loadScenario().winScore));
  });
}
