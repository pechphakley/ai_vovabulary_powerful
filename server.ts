import 'dotenv/config';
import { createAdminRouter } from './admin.routes.ts';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import { pathToFileURL } from 'node:url';

const PORT = 3000;
const MODEL_PRIMARY = 'gemini-4-hydrogen';
const MODEL_FALLBACK = 'gemini-3.1-flash-lite';
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!process.env.VERCEL) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Server-side Gemini client with required telemetry header
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Simple per-IP sliding-window rate limiter for AI endpoints
const rateWindowMs = 60_000;
const maxRequestsPerWindow = 40;
const ipHits = new Map<string, number[]>();

function rateLimitAI(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const timestamps = (ipHits.get(ip) || []).filter((t) => now - t < rateWindowMs);
  if (timestamps.length >= maxRequestsPerWindow) {
    return res.status(429).json({
      error: 'Too many AI requests. Please wait a minute before trying again.',
      code: 'RATE_LIMITED',
    });
  }
  timestamps.push(now);
  ipHits.set(ip, timestamps);
  next();
}

// Bounded in-memory caches and duplicate request coalescing
const vocabCache = new Map<string, { data: unknown; expiresAt: number }>();
const wordVocabCache = new Map<string, { data: unknown; expiresAt: number }>();
const imageSearchCache = new Map<string, { data: unknown; expiresAt: number }>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
let primaryQuotaCooldownUntil = 0;

// Real runtime usage counters (never mocked)
const apiUsageStats = {
  startedAt: new Date().toISOString(),
  vocabRequests: 0,
  vocabCacheHits: 0,
  sentenceRequests: 0,
  tutorRequests: 0,
  imageSearchRequests: 0,
  imageCacheHits: 0,
  quizRequests: 0,
  readingRequests: 0,
  fallbackModelCalls: 0,
  aiErrors: 0,
};

function getCached<T>(cache: Map<string, { data: unknown; expiresAt: number }>, key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached(cache: Map<string, { data: unknown; expiresAt: number }>, key: string, data: unknown) {
  if (cache.size > 300) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 4): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Do not retry auth, missing key, or quota errors
      if (
        msg.includes('GEMINI_API_KEY_MISSING') ||
        msg.includes('403') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('API_KEY_INVALID') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED')
      ) {
        throw err;
      }
      if (attempt < maxAttempts) {
        const isHighDemand = msg.includes('503') || msg.includes('UNAVAILABLE');
        const baseMs = isHighDemand ? 1100 : 450;
        const delayMs = baseMs * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 250);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastError;
}

function isQuotaOrBusyError(err: unknown): { isQuota: boolean; isBusy: boolean } {
  const msg = err instanceof Error ? err.message : String(err);
  return {
    isQuota: msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED'),
    isBusy: msg.includes('503') || msg.includes('UNAVAILABLE'),
  };
}

async function generateWithQuotaFallback(
  ai: GoogleGenAI,
  contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'],
  baseConfig?: Record<string, unknown>
): Promise<{ text: string | undefined; modelUsed: string; fallbackUsed: boolean }> {
  const now = Date.now();
  const candidates =
    now < primaryQuotaCooldownUntil
      ? [MODEL_FALLBACK]
      : [MODEL_PRIMARY, MODEL_FALLBACK];

  let lastError: unknown;
  for (const model of candidates) {
    const config =
      model === MODEL_PRIMARY
        ? {
            ...(baseConfig || {}),
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          }
        : baseConfig;

    try {
      const response = await withRetry(
        () =>
          ai.models.generateContent({
            model,
            contents,
            config,
          }),
        model === MODEL_PRIMARY ? 2 : 3
      );
      const fallbackUsed = model === MODEL_FALLBACK;
      if (fallbackUsed) {
        apiUsageStats.fallbackModelCalls += 1;
      }
      return { text: response.text, modelUsed: model, fallbackUsed };
    } catch (err) {
      lastError = err;
      const { isQuota, isBusy } = isQuotaOrBusyError(err);
      if (model === MODEL_PRIMARY && (isQuota || isBusy)) {
        if (isQuota) {
          primaryQuotaCooldownUntil = Date.now() + 10 * 60 * 1000;
        }
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function cleanJsonResponse(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function normalizeCEFR(val: unknown): 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' {
  const match = String(val || '').toUpperCase().match(/\b(A1|A2|B1|B2|C1|C2)\b/);
  return (match ? match[1] : 'B1') as 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
}

function ensureSlashes(ipa: unknown): string {
  const s = String(ipa || '').trim();
  if (!s) return '';
  const inner = s.replace(/^\/+|\/+$/g, '');
  return inner ? `/${inner}/` : '';
}

function mapGeminiError(err: unknown): { status: number; message: string; code: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY_MISSING')) {
    return {
      status: 503,
      code: 'GEMINI_NOT_CONFIGURED',
      message:
        'Gemini AI is not configured yet. Please check your GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      code: 'QUOTA_EXHAUSTED',
      message:
        'Your Gemini API quota has been reached for both standard and lite models. Wait 1 minute if you hit a per-minute limit, try smaller batches, or select a billing-enabled API key in Settings > Secrets for higher quota.',
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE')) {
    return {
      status: 503,
      code: 'AI_TEMPORARILY_BUSY',
      message:
        'Gemini AI is experiencing temporary high demand. Please wait a few seconds and try again.',
    };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      message:
        'Gemini API key was rejected. Please verify your API key in Settings > Secrets.',
    };
  }
  return {
    status: 502,
    code: 'AI_SERVICE_ERROR',
    message: `AI request failed: ${raw.slice(0, 220)}`,
  };
}

// Authorized Wikimedia Commons HTTPS image search (strictly allowlisted host, zero SSRF)
interface ImageCandidate {
  url: string;
  title: string;
  attribution: string;
}

async function searchWikimediaImages(query: string, limit = 6): Promise<ImageCandidate[]> {
  const cleanQuery = query.trim().slice(0, 120);
  if (!cleanQuery) return [];
  const cacheKey = `${cleanQuery.toLowerCase()}::${limit}`;
  const cached = getCached<ImageCandidate[]>(imageSearchCache, cacheKey);
  if (cached) {
    apiUsageStats.imageCacheHits += 1;
    return cached;
  }

  apiUsageStats.imageSearchRequests += 1;
  const endpoint = new URL('https://commons.wikimedia.org/w/api.php');
  endpoint.searchParams.set('action', 'query');
  endpoint.searchParams.set('generator', 'search');
  endpoint.searchParams.set('gsrsearch', `${cleanQuery} filetype:bitmap`);
  endpoint.searchParams.set('gsrnamespace', '6');
  endpoint.searchParams.set('gsrlimit', String(Math.min(12, Math.max(2, limit))));
  endpoint.searchParams.set('prop', 'imageinfo');
  endpoint.searchParams.set('iiprop', 'url|mime|extmetadata');
  endpoint.searchParams.set('iiurlwidth', '800');
  endpoint.searchParams.set('format', 'json');

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch(endpoint.toString(), {
      headers: {
        'User-Agent': 'VocabMasterAI/1.0 (Educational English-Khmer Learning App)',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              thumburl?: string;
              url?: string;
              mime?: string;
              extmetadata?: {
                Artist?: { value?: string };
                LicenseShortName?: { value?: string };
              };
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages || {});
    const results: ImageCandidate[] = [];
    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const mime = (info.mime || '').toLowerCase();
      if (!mime.startsWith('image/jpeg') && !mime.startsWith('image/png') && !mime.startsWith('image/webp')) {
        continue;
      }
      const url = info.thumburl || info.url;
      if (!url || !url.startsWith('https://')) continue;
      const cleanTitle = (page.title || cleanQuery).replace(/^File:/i, '').replace(/\.[^.]+$/, '');
      const license = info.extmetadata?.LicenseShortName?.value || 'Wikimedia Commons';
      results.push({
        url,
        title: cleanTitle.slice(0, 120),
        attribution: `Wikimedia Commons (${license})`,
      });
    }

    setCached(imageSearchCache, cacheKey, results);
    return results;
  } catch {
    return [];
  }
}

// Zod schemas for strict request and AI output validation
const VocabRequestSchema = z.object({
  words: z.array(z.string().trim().min(1).max(80)).min(1).max(15),
  includeMultipleMeanings: z.boolean().optional().default(false),
  bypassCache: z.boolean().optional().default(false),
});

const GeneratedVocabItemSchema = z.object({
  word: z.string().min(1),
  senseLabel: z.string().optional().default(''),
  partOfSpeech: z.string().min(1),
  ipa: z.object({
    us: z.string(),
    uk: z.string(),
  }),
  syllables: z.array(z.string()).min(1),
  stress: z.number().int().min(1).max(12),
  simpleEnglishDefinition: z.string().min(1),
  khmerMeaning: z.string().min(1),
  exampleSentences: z.array(z.string().min(1)).min(3),
  synonyms: z.array(z.string()),
  antonyms: z.array(z.string()),
  wordFamily: z.array(z.string()),
  commonCollocations: z.array(z.string()),
  imageDescription: z.string().min(1),
  difficultyLevel: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  category: z.string().min(1),
  commonMistakes: z.array(
    z.object({
      incorrect: z.string(),
      correct: z.string(),
      explanationKhmer: z.string(),
    })
  ),
});

const SentenceRequestSchema = z.object({
  word: z.string().trim().min(1).max(80),
  partOfSpeech: z.string().trim().max(40).optional().default(''),
  definition: z.string().trim().max(400).optional().default(''),
  sentence: z.string().trim().min(2).max(600),
});

const SentenceFeedbackSchema = z.object({
  originalSentence: z.string(),
  isCorrect: z.boolean(),
  correctedSentence: z.string(),
  highlightedErrors: z.array(
    z.object({
      wrong: z.string(),
      fix: z.string(),
      reason: z.string(),
    })
  ),
  grammarExplanationKhmer: z.string(),
  vocabularyUsageFeedback: z.string(),
  naturalAlternative: z.string(),
  grammarRule: z.string(),
  additionalExample: z.string(),
  suggestedDifficulty: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']),
  followUpTask: z.string(),
});

const TutorRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(2000),
      })
    )
    .min(1)
    .max(24),
  context: z
    .object({
      lessonName: z.string().max(140).optional(),
      words: z.array(z.string().max(80)).max(30).optional(),
    })
    .optional(),
});

const UploadImageSchema = z.object({
  dataUrl: z.string().min(20).max(3_200_000),
  word: z.string().max(80).optional(),
});

const QuizAIRequestSchema = z.object({
  words: z
    .array(
      z.object({
        word: z.string().min(1).max(80),
        partOfSpeech: z.string().max(40),
        definition: z.string().max(400),
      })
    )
    .min(1)
    .max(12),
});

const ReadingStoryRequestSchema = z.object({
  words: z
    .array(
      z.object({
        word: z.string().trim().min(1).max(80),
        partOfSpeech: z.string().trim().max(40).optional().default(''),
        khmerMeaning: z.string().trim().max(300).optional().default(''),
      })
    )
    .min(2)
    .max(12),
  level: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']).optional().default('B1'),
  theme: z.string().trim().min(2).max(100).optional().default('Everyday Life in Cambodia'),
  bypassCache: z.boolean().optional().default(false),
});

const ReadingStoryResponseSchema = z.object({
  title: z.string().min(2),
  paragraphs: z.array(z.string().min(20)).min(2).max(5),
  khmerTranslation: z.array(z.string().min(10)).min(2).max(5),
  questions: z
    .array(
      z.object({
        question: z.string().min(5),
        options: z.array(z.string().min(1)).min(3).max(4),
        correctIndex: z.number().int().min(0).max(3),
        explanationKhmer: z.string().min(4),
      })
    )
    .min(2)
    .max(4),
});

export async function createApp() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use('/api/catalog', createAdminRouter());
  app.use('/api/ai', (_req, res, next) => {
    res.once('finish', () => {
      if (res.statusCode === 429 || res.statusCode >= 500) apiUsageStats.aiErrors += 1;
    });
    next();
  });

  // Serve safely uploaded vocabulary images
  app.get('/api/uploads/:filename', (req, res) => {
    const filename = path.basename(req.params.filename);
    if (!/^[a-zA-Z0-9_\-]+\.(png|jpg|jpeg|webp)$/.test(filename)) {
      return res.status(400).json({ error: 'Invalid filename' });
    }
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(403).json({ error: 'Access denied' });
    }
    if (!fs.existsSync(resolved)) {
      return res.status(404).json({ error: 'Image not found' });
    }
    return res.sendFile(resolved);
  });

  // Health and real API usage metrics endpoint
  app.get('/api/health', (_req, res) => {
    const hasKey = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      ok: true,
      geminiConfigured: hasKey,
      model: MODEL_PRIMARY,
      fallbackModel: MODEL_FALLBACK,
      usage: apiUsageStats,
    });
  });

  // Upload custom vocabulary image (returns real HTTPS or origin URL)
  app.post('/api/images/upload', (req, res) => {
    if (process.env.VERCEL) {
      return res.status(503).json({ error: 'Image uploads need persistent storage on this deployment. Please use image search instead.' });
    }
    const parsed = UploadImageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid image payload.' });
    }
    const match = parsed.data.dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      return res.status(400).json({ error: 'Only PNG, JPEG, or WebP images are supported.' });
    }
    const mime = match[1];
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.byteLength > 2 * 1024 * 1024) {
      return res.status(413).json({ error: 'Image exceeds 2MB maximum size.' });
    }
    const fileId = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const dest = path.resolve(UPLOADS_DIR, fileId);
    if (!dest.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(400).json({ error: 'Invalid upload destination.' });
    }
    fs.writeFileSync(dest, buffer);

    const appUrl = (process.env.APP_URL || '').replace(/\/$/, '');
    const publicUrl = appUrl.startsWith('https://')
      ? `${appUrl}/api/uploads/${fileId}`
      : `/api/uploads/${fileId}`;

    return res.json({ url: publicUrl });
  });

  // Search authorized educational images from Wikimedia Commons
  app.post('/api/images/search', rateLimitAI, async (req, res) => {
    const querySchema = z.object({
      query: z.string().trim().min(1).max(120),
      limit: z.number().int().min(1).max(10).optional().default(6),
    });
    const parsed = querySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a search query.' });
    }
    const candidates = await searchWikimediaImages(parsed.data.query, parsed.data.limit);
    return res.json({ images: candidates });
  });

  // Real Gemini Vocabulary Generator (Single & Bulk + Multi-meaning + Per-word Cache + Quota Fallback)
  app.post('/api/ai/vocabulary', rateLimitAI, async (req, res) => {
    const parsedReq = VocabRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      return res.status(400).json({
        error: 'Please enter 1 to 15 valid English words.',
        details: parsedReq.error.flatten(),
      });
    }

    const { words, includeMultipleMeanings, bypassCache } = parsedReq.data;
    const normalizedWords = Array.from(new Set(words.map((w) => w.trim()).filter(Boolean)));
    const multiFlag = includeMultipleMeanings && normalizedWords.length === 1;
    const cacheKey = `${normalizedWords.map((w) => w.toLowerCase()).sort().join('|')}::multi=${multiFlag}`;

    // Check per-word cache first so already-generated words consume 0 AI quota
    const cachedByWord = new Map<string, Array<Record<string, unknown>>>();
    const uncachedWords: string[] = [];
    if (!bypassCache) {
      for (const word of normalizedWords) {
        const wKey = `${word.toLowerCase()}::multi=${multiFlag}`;
        const hit = getCached<Array<Record<string, unknown>>>(wordVocabCache, wKey);
        if (hit && hit.length > 0) {
          cachedByWord.set(word.toLowerCase(), hit);
        } else {
          uncachedWords.push(word);
        }
      }
      if (uncachedWords.length === 0) {
        apiUsageStats.vocabCacheHits += 1;
        const combined = normalizedWords.flatMap((w) => cachedByWord.get(w.toLowerCase()) || []);
        return res.json({ entries: combined, cached: true, modelUsed: 'cache' });
      }
    } else {
      uncachedWords.push(...normalizedWords);
    }

    const existingFlight = inFlightRequests.get(cacheKey);
    if (existingFlight) {
      try {
        const result = (await existingFlight) as {
          entries: unknown;
          modelUsed: string;
          fallbackUsed: boolean;
        };
        return res.json({
          entries: result.entries,
          cached: false,
          modelUsed: result.modelUsed,
          fallbackUsed: result.fallbackUsed,
        });
      } catch (err) {
        const mapped = mapGeminiError(err);
        return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
      }
    }

    const run = async () => {
      apiUsageStats.vocabRequests += 1;
      const ai = getGeminiClient();

      const prompt = `Generate complete, accurate English-Khmer learner dictionary entries for Cambodian students for these English word(s):
${uncachedWords.map((w, i) => `${i + 1}. ${w}`).join('\n')}

Strict pedagogical rules:
- Provide accurate American (us) and British (uk) IPA in slashes.
- Split syllables accurately and give the 1-based primary stressed syllable index (stress).
- Write a clear, simple English definition suitable for learners.
- Write an accurate, natural Cambodian Khmer meaning (khmerMeaning) in proper Khmer script (Unicode).
- Provide at least 3 natural, everyday example sentences per entry.
- Provide useful synonyms, wordFamily, and commonCollocations.
- Only include real antonyms; if no meaningful antonym exists, return an empty array [].
- Provide a concrete, realistic visual scene description (imageDescription) suitable for searching an educational photograph (e.g. before-and-after for renovate, conceptual visual for abstract words). Do NOT output any image URL.
- Provide at least 1 realistic common grammar or usage mistake made by Cambodian/ESL learners with a clear Khmer explanation (explanationKhmer).
- Estimate CEFR level (A1, A2, B1, B2, C1, or C2) and a concise category.
${
  multiFlag
    ? '- Because this word may have multiple common meanings or parts of speech, return up to 3 distinct entries with clear senseLabel values (e.g., "verb — repair/upgrade", "noun — ...") if genuinely distinct; otherwise return 1 entry.'
    : '- Return exactly 1 primary entry per input word.'
}`;

      const genResult = await generateWithQuotaFallback(ai, prompt, {
        systemInstruction:
          'You are a professional English-Khmer lexicographer and ESL teacher for Cambodian students. Return strictly valid JSON matching the requested schema. Never invent URLs.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            entries: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  word: { type: Type.STRING },
                  senseLabel: { type: Type.STRING },
                  partOfSpeech: { type: Type.STRING },
                  ipa: {
                    type: Type.OBJECT,
                    properties: {
                      us: { type: Type.STRING },
                      uk: { type: Type.STRING },
                    },
                    required: ['us', 'uk'],
                  },
                  syllables: { type: Type.ARRAY, items: { type: Type.STRING } },
                  stress: { type: Type.INTEGER },
                  simpleEnglishDefinition: { type: Type.STRING },
                  khmerMeaning: { type: Type.STRING },
                  exampleSentences: { type: Type.ARRAY, items: { type: Type.STRING } },
                  synonyms: { type: Type.ARRAY, items: { type: Type.STRING } },
                  antonyms: { type: Type.ARRAY, items: { type: Type.STRING } },
                  wordFamily: { type: Type.ARRAY, items: { type: Type.STRING } },
                  commonCollocations: { type: Type.ARRAY, items: { type: Type.STRING } },
                  imageDescription: { type: Type.STRING },
                  difficultyLevel: {
                    type: Type.STRING,
                    enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
                  },
                  category: { type: Type.STRING },
                  commonMistakes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        incorrect: { type: Type.STRING },
                        correct: { type: Type.STRING },
                        explanationKhmer: { type: Type.STRING },
                      },
                      required: ['incorrect', 'correct', 'explanationKhmer'],
                    },
                  },
                },
                required: [
                  'word',
                  'partOfSpeech',
                  'ipa',
                  'syllables',
                  'stress',
                  'simpleEnglishDefinition',
                  'khmerMeaning',
                  'exampleSentences',
                  'synonyms',
                  'antonyms',
                  'wordFamily',
                  'commonCollocations',
                  'imageDescription',
                  'difficultyLevel',
                  'category',
                  'commonMistakes',
                ],
              },
            },
          },
          required: ['entries'],
        },
      });

      const rawText = cleanJsonResponse(genResult.text);
      const jsonParsed = JSON.parse(rawText) as { entries?: Array<Record<string, unknown>> };
      const normalizedEntries = (jsonParsed.entries || []).map((entry) => {
        const rawSyllables = Array.isArray(entry.syllables)
          ? entry.syllables.map((s) => String(s || '').trim()).filter(Boolean)
          : [];
        const syllables =
          rawSyllables.length > 0 ? rawSyllables : [String(entry.word || 'word').trim()];
        const rawStress = Number(entry.stress);
        const stress = Number.isFinite(rawStress)
          ? Math.max(1, Math.min(syllables.length, Math.round(rawStress)))
          : 1;
        const ipaObj = (entry.ipa as { us?: string; uk?: string } | undefined) || {};
        return {
          ...entry,
          ipa: {
            us: ensureSlashes(ipaObj.us),
            uk: ensureSlashes(ipaObj.uk || ipaObj.us),
          },
          syllables,
          stress,
          difficultyLevel: normalizeCEFR(entry.difficultyLevel),
        };
      });

      const validated = z
        .object({ entries: z.array(GeneratedVocabItemSchema).min(1) })
        .parse({ entries: normalizedEntries });

      // Enrich each entry with a verified HTTPS image from Wikimedia Commons (never fabricated)
      const enrichedFresh = await Promise.all(
        validated.entries.map(async (entry) => {
          const candidates = await searchWikimediaImages(
            `${entry.word} ${entry.category}`,
            3
          );
          const fallbackCandidates =
            candidates.length > 0
              ? candidates
              : await searchWikimediaImages(entry.word, 3);
          const picked = fallbackCandidates[0] ?? null;
          return {
            ...entry,
            imageUrl: picked ? picked.url : null,
            imageAttribution: picked ? picked.attribution : undefined,
          };
        })
      );

      // Save each generated word individually into wordVocabCache
      const freshGrouped = new Map<string, Array<Record<string, unknown>>>();
      for (const item of enrichedFresh) {
        const key = item.word.trim().toLowerCase();
        const list = freshGrouped.get(key) || [];
        list.push(item as Record<string, unknown>);
        freshGrouped.set(key, list);
      }
      for (const [wordLower, list] of freshGrouped.entries()) {
        setCached(wordVocabCache, `${wordLower}::multi=${multiFlag}`, list);
        if (!multiFlag) {
          setCached(wordVocabCache, `${wordLower}::multi=false`, list);
        }
      }

      // Merge cached + newly generated entries cleanly in requested order
      const mergedEntries: Array<Record<string, unknown>> = [];
      for (const reqWord of normalizedWords) {
        const lower = reqWord.toLowerCase();
        const fromCache = cachedByWord.get(lower);
        const fromFresh = freshGrouped.get(lower);
        if (fromCache) {
          mergedEntries.push(...fromCache);
        } else if (fromFresh) {
          mergedEntries.push(...fromFresh);
        }
      }
      // Append any remaining fresh entries whose spelling was normalized by Gemini (e.g., typo fix)
      const includedWords = new Set(
        mergedEntries.map((e) => String(e.word || '').trim().toLowerCase())
      );
      for (const item of enrichedFresh) {
        if (!includedWords.has(item.word.trim().toLowerCase())) {
          mergedEntries.push(item as Record<string, unknown>);
        }
      }

      setCached(vocabCache, cacheKey, mergedEntries);
      return {
        entries: mergedEntries,
        modelUsed: genResult.modelUsed,
        fallbackUsed: genResult.fallbackUsed,
      };
    };

    const promise = run();
    inFlightRequests.set(cacheKey, promise);
    try {
      const result = await promise;
      return res.json({
        entries: result.entries,
        cached: cachedByWord.size > 0,
        partialCacheHits: cachedByWord.size,
        modelUsed: result.modelUsed,
        fallbackUsed: result.fallbackUsed,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  });

  // Real Gemini AI Sentence Writing Tutor
  app.post('/api/ai/sentence-feedback', rateLimitAI, async (req, res) => {
    const parsedReq = SentenceRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      return res.status(400).json({ error: 'Please write a sentence before submitting.' });
    }

    const { word, partOfSpeech, definition, sentence } = parsedReq.data;
    apiUsageStats.sentenceRequests += 1;

    try {
      const ai = getGeminiClient();
      const prompt = `Evaluate this English sentence written by a Cambodian student practicing the target vocabulary word.

Target word: "${word}" (${partOfSpeech || 'vocabulary'})
Definition: ${definition || 'Use standard English dictionary meaning.'}
Student sentence: "${sentence}"

Rules:
1. CRITICAL: Do NOT mark a grammatically correct, natural sentence as incorrect simply because another phrasing sounds more polished. If the sentence is grammatically valid and uses the target word accurately, set isCorrect: true, set correctedSentence identical to originalSentence, and leave highlightedErrors empty [].
2. If there ARE grammar, spelling, tense, article, preposition, or word-form errors (or the target word is missing/misused), set isCorrect: false, provide the correctedSentence, list each specific error in highlightedErrors, and write a clear, friendly Khmer grammar explanation (grammarExplanationKhmer) in proper Khmer script.
3. Always provide helpful vocabularyUsageFeedback, a naturalAlternative sentence, a concise grammarRule, an additionalExample using "${word}", an estimated CEFR suggestedDifficulty (A1-C2), and a short followUpTask.`;

      const genResult = await generateWithQuotaFallback(ai, prompt, {
        systemInstruction:
          'You are an encouraging, precise English writing teacher fluent in Khmer. Return strictly valid JSON matching the schema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            originalSentence: { type: Type.STRING },
            isCorrect: { type: Type.BOOLEAN },
            correctedSentence: { type: Type.STRING },
            highlightedErrors: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  wrong: { type: Type.STRING },
                  fix: { type: Type.STRING },
                  reason: { type: Type.STRING },
                },
                required: ['wrong', 'fix', 'reason'],
              },
            },
            grammarExplanationKhmer: { type: Type.STRING },
            vocabularyUsageFeedback: { type: Type.STRING },
            naturalAlternative: { type: Type.STRING },
            grammarRule: { type: Type.STRING },
            additionalExample: { type: Type.STRING },
            suggestedDifficulty: {
              type: Type.STRING,
              enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
            },
            followUpTask: { type: Type.STRING },
          },
          required: [
            'originalSentence',
            'isCorrect',
            'correctedSentence',
            'highlightedErrors',
            'grammarExplanationKhmer',
            'vocabularyUsageFeedback',
            'naturalAlternative',
            'grammarRule',
            'additionalExample',
            'suggestedDifficulty',
            'followUpTask',
          ],
        },
      });

      const raw = JSON.parse(cleanJsonResponse(genResult.text) || '{}') as Record<string, unknown>;
      const validated = SentenceFeedbackSchema.parse({
        ...raw,
        originalSentence: sentence,
        suggestedDifficulty: normalizeCEFR(raw.suggestedDifficulty),
      });
      return res.json({ feedback: validated, modelUsed: genResult.modelUsed });
    } catch (err) {
      const mapped = mapGeminiError(err);
      return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  // Real Gemini AI English Tutor Chat
  app.post('/api/ai/tutor', rateLimitAI, async (req, res) => {
    const parsedReq = TutorRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      return res.status(400).json({ error: 'Invalid chat message payload.' });
    }

    apiUsageStats.tutorRequests += 1;
    const { messages, context } = parsedReq.data;

    try {
      const ai = getGeminiClient();
      const contextLine =
        context && (context.lessonName || (context.words && context.words.length > 0))
          ? `\nStudent's authorized study context:\n- Active Lesson: ${context.lessonName || 'None selected'}\n- Vocabulary words: ${(context.words || []).join(', ')}`
          : '\nNo lesson context attached.';

      const systemInstruction = `You are VocabMaster AI Tutor, a warm, knowledgeable English teacher specializing in helping Cambodian students progress from Beginner (A1) to Advanced (C1/C2).
Capabilities:
- Explain vocabulary clearly with examples and Khmer translations.
- Compare confusing or similar English words clearly.
- Teach pronunciation using IPA, syllable stress, and practical tips.
- Explain grammar rules step by step using clear English plus Khmer explanations in proper Khmer Unicode script.
- Create quick practice exercises and ask a helpful follow-up question to keep the student engaged.
- Keep formatting clean and scannable with short paragraphs and numbered examples.${contextLine}`;

      const contents = messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

      const genResult = await generateWithQuotaFallback(ai, contents, { systemInstruction });

      return res.json({
        reply: (genResult.text || 'I could not generate a response right now.').trim(),
        modelUsed: genResult.modelUsed,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  // Optional AI-generated Fill-in-the-blank & Sentence Completion questions (cached)
  app.post('/api/ai/quiz-questions', rateLimitAI, async (req, res) => {
    const parsedReq = QuizAIRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      return res.status(400).json({ error: 'Provide between 1 and 12 vocabulary words.' });
    }

    const cacheKey = `quiz::${parsedReq.data.words
      .map((w) => w.word.toLowerCase())
      .sort()
      .join('|')}`;
    const cached = getCached<unknown>(vocabCache, cacheKey);
    if (cached) {
      return res.json({ questions: cached, cached: true });
    }

    apiUsageStats.quizRequests += 1;

    try {
      const ai = getGeminiClient();
      const prompt = `Create 1 natural fill-in-the-blank context sentence for each vocabulary word below, using "_____" exactly once where the target word fits, plus a concise Khmer hint and brief explanation.
Words:
${parsedReq.data.words.map((w) => `- ${w.word} (${w.partOfSpeech}): ${w.definition}`).join('\n')}`;

      const genResult = await generateWithQuotaFallback(ai, prompt, {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  word: { type: Type.STRING },
                  sentenceWithBlank: { type: Type.STRING },
                  hintKhmer: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                },
                required: ['word', 'sentenceWithBlank', 'hintKhmer', 'explanation'],
              },
            },
          },
          required: ['questions'],
        },
      });

      const data = JSON.parse(cleanJsonResponse(genResult.text) || '{}');
      const questions = Array.isArray(data.questions) ? data.questions : [];
      setCached(vocabCache, cacheKey, questions);
      return res.json({ questions, cached: false, modelUsed: genResult.modelUsed });
    } catch (err) {
      const mapped = mapGeminiError(err);
      return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  // Real Gemini AI Contextual Reading Story Generator (cached + quota fallback)
  app.post('/api/ai/reading-story', rateLimitAI, async (req, res) => {
    const parsedReq = ReadingStoryRequestSchema.safeParse(req.body);
    if (!parsedReq.success) {
      return res.status(400).json({
        error: 'Please choose between 2 and 12 vocabulary words to generate a reading story.',
      });
    }

    const { words, level, theme, bypassCache } = parsedReq.data;
    const cacheKey = `story::${level}::${theme.toLowerCase()}::${words
      .map((w) => w.word.toLowerCase())
      .sort()
      .join('|')}`;

    if (!bypassCache) {
      const cached = getCached<Record<string, unknown>>(vocabCache, cacheKey);
      if (cached) {
        return res.json({ story: cached, cached: true, modelUsed: 'cache' });
      }
    }

    apiUsageStats.readingRequests += 1;

    try {
      const ai = getGeminiClient();
      const prompt = `Write an engaging, natural English reading passage for Cambodian ESL students at CEFR ${level} level.

Theme: ${theme}
Target vocabulary words (MUST naturally include ALL of these words in the story, using standard forms):
${words.map((w) => `- ${w.word}${w.partOfSpeech ? ` (${w.partOfSpeech})` : ''}${w.khmerMeaning ? `: ${w.khmerMeaning}` : ''}`).join('\n')}

Strict requirements:
- Write 3 clear paragraphs (total ~150-220 words) appropriate for CEFR ${level}.
- Provide a natural Cambodian Khmer translation in proper Khmer Unicode script (khmerTranslation) with the exact same number of paragraphs (3 paragraphs, matching paragraph-by-paragraph).
- Create 3 multiple-choice reading comprehension questions (each with 4 options, 0-based correctIndex, and a concise Khmer explanation in explanationKhmer).`;

      const genResult = await generateWithQuotaFallback(ai, prompt, {
        systemInstruction:
          'You are an expert English reading teacher and Khmer translator for Cambodian students. Return strictly valid JSON matching the schema.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            paragraphs: { type: Type.ARRAY, items: { type: Type.STRING } },
            khmerTranslation: { type: Type.ARRAY, items: { type: Type.STRING } },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  options: { type: Type.ARRAY, items: { type: Type.STRING } },
                  correctIndex: { type: Type.INTEGER },
                  explanationKhmer: { type: Type.STRING },
                },
                required: ['question', 'options', 'correctIndex', 'explanationKhmer'],
              },
            },
          },
          required: ['title', 'paragraphs', 'khmerTranslation', 'questions'],
        },
      });

      const raw = JSON.parse(cleanJsonResponse(genResult.text) || '{}') as Record<string, unknown>;
      const validated = ReadingStoryResponseSchema.parse(raw);
      const storyPayload = {
        ...validated,
        level,
        theme,
        targetWords: words.map((w) => w.word),
      };
      setCached(vocabCache, cacheKey, storyPayload);
      return res.json({
        story: storyPayload,
        cached: false,
        modelUsed: genResult.modelUsed,
        fallbackUsed: genResult.fallbackUsed,
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      return res.status(mapped.status).json({ error: mapped.message, code: mapped.code });
    }
  });

  // Mount Vite middleware in dev or serve static production build
  if (!process.env.VERCEL && process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (!process.env.VERCEL) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

async function startServer() {
  const app = await createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VocabMaster AI server listening on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL && process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
