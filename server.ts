import express from 'express';
import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';

dotenv.config();

function getFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string };
      if (cfg.projectId && cfg.projectId !== 'remixed-project-id') return cfg.projectId;
    }
  } catch {
    // ignore missing config
  }
  return process.env.GOOGLE_CLOUD_PROJECT || '';
}

function getFirebaseAdminAuth() {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase project ID is not configured.');
  }
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAdminAuth(app);
}

async function requireFirebaseUser(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Please sign in to use camera scanning.' });
    return;
  }
  try {
    const decoded = await getFirebaseAdminAuth().verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified account required.' });
      return;
    }
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired sign-in session. Please reload and try again.' });
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const MAX_BASE64_LENGTH = 16 * 1024 * 1024; // ~12MB raw image

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function validateImagePayload(body: unknown): { imageBase64: string; mimeType: string } {
  if (!body || typeof body !== 'object') {
    throw new Error('Invalid request payload.');
  }
  const obj = body as Record<string, unknown>;
  const rawBase64 = typeof obj.imageBase64 === 'string' ? obj.imageBase64.trim() : '';
  const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType.trim().toLowerCase() : 'image/jpeg';

  if (!rawBase64) {
    throw new Error('No image data provided.');
  }
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new Error('Unsupported image format. Please use JPEG, PNG, or WebP.');
  }
  const cleaned = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
  if (!cleaned || cleaned.length > MAX_BASE64_LENGTH) {
    throw new Error('Image is too large. Please capture or upload a smaller photo.');
  }
  return { imageBase64: cleaned, mimeType };
}

function parseJsonSafe<T>(text: string | undefined): T | null {
  if (!text) return null;
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '18mb' }));

  app.post('/api/scan/odometer', requireFirebaseUser, async (req, res) => {
    try {
      const { imageBase64, mimeType } = validateImagePayload(req.body);
      const ai = getGeminiClient();

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          system_instruction:
            'You read vehicle dashboard odometer displays with high precision. Return strictly JSON matching the requested schema. Ignore trip meters (TRIP A / TRIP B), speedometers, RPM gauges, clock times, or outside temperatures—focus ONLY on the main total odometer reading in kilometres (or miles if clearly labeled). If you cannot read a valid odometer number, return odometerKm as null and explain briefly in notes.',
          input: [
            {
              type: 'image',
              mime_type: mimeType,
              data: imageBase64,
            },
            {
              type: 'text',
              text: 'Read the main total odometer value from this dashboard photo.',
            },
          ],
          generation_config: {
            thinking_level: 'minimal',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                odometerKm: {
                  type: ['number', 'null'],
                  description: 'Main total odometer integer reading without commas or decimals.',
                },
                rawText: {
                  type: 'string',
                  description: 'Exact digits seen on the odometer display.',
                },
                confidence: {
                  type: 'string',
                  enum: ['high', 'medium', 'low'],
                },
                notes: {
                  type: 'string',
                  description: 'Short note if unclear or if a unit/trip meter was ignored.',
                },
              },
              required: ['odometerKm', 'rawText', 'confidence', 'notes'],
            },
          },
          store: false,
        }),
        20000,
        'Scanner timed out waiting for reading. Please retry.'
      );

      const parsed = parseJsonSafe<{
        odometerKm: number | null;
        rawText: string;
        confidence: 'high' | 'medium' | 'low';
        notes: string;
      }>(interaction.output_text);

      if (!parsed) {
        res.status(502).json({ error: 'Could not interpret odometer response. Please try a clearer photo.' });
        return;
      }

      res.json(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to scan odometer.';
      const status = msg.includes('GEMINI_API_KEY')
        ? 500
        : msg.includes('timed out')
        ? 504
        : msg.includes('Invalid') || msg.includes('No image') || msg.includes('Unsupported') || msg.includes('too large')
        ? 400
        : 502;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/scan/fuel-pump', requireFirebaseUser, async (req, res) => {
    try {
      const { imageBase64, mimeType } = validateImagePayload(req.body);
      const ai = getGeminiClient();

      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          system_instruction:
            'You read fuel dispenser / petrol pump machine digital screens and receipts. Extract the three core fueling values: totalAmount (total sale/cost in currency), litres (volume dispensed), and pricePerLitre (unit rate per litre). Many fuel pumps show 3 stacked LED rows: Top = Total Sale/Amount/Rs, Middle = Litres/Volume, Bottom = Price/Rate per Litre. Carefully verify the math (totalAmount ≈ litres × pricePerLitre) and watch for decimal points. Return strictly JSON matching the schema. If a field is completely unreadable, return null for it.',
          input: [
            {
              type: 'image',
              mime_type: mimeType,
              data: imageBase64,
            },
            {
              type: 'text',
              text: 'Extract the total amount, litres, and price per litre from this fuel pump machine photo.',
            },
          ],
          generation_config: {
            thinking_level: 'minimal',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                totalAmount: {
                  type: ['number', 'null'],
                  description: 'Total sale/payment amount shown on the fuel pump.',
                },
                litres: {
                  type: ['number', 'null'],
                  description: 'Volume of fuel dispensed in litres.',
                },
                pricePerLitre: {
                  type: ['number', 'null'],
                  description: 'Price or rate per single litre.',
                },
                rawText: {
                  type: 'string',
                  description: 'Brief raw text summary of the numbers read from the pump display.',
                },
                confidence: {
                  type: 'string',
                  enum: ['high', 'medium', 'low'],
                },
                notes: {
                  type: 'string',
                  description: 'Short note about glare, partial digits, or calculation.',
                },
              },
              required: ['totalAmount', 'litres', 'pricePerLitre', 'rawText', 'confidence', 'notes'],
            },
          },
          store: false,
        }),
        20000,
        'Scanner timed out waiting for reading. Please retry.'
      );

      const parsed = parseJsonSafe<{
        totalAmount: number | null;
        litres: number | null;
        pricePerLitre: number | null;
        rawText: string;
        confidence: 'high' | 'medium' | 'low';
        notes: string;
      }>(interaction.output_text);

      if (!parsed) {
        res.status(502).json({ error: 'Could not interpret fuel pump response. Please try a clearer photo.' });
        return;
      }

      // Auto-complete a single missing numeric value from the other two
      let { totalAmount, litres, pricePerLitre } = parsed;
      const validNum = (n: number | null | undefined): n is number =>
        typeof n === 'number' && Number.isFinite(n) && n > 0;

      if (validNum(totalAmount) && validNum(litres) && !validNum(pricePerLitre)) {
        pricePerLitre = Number((totalAmount / litres).toFixed(2));
      } else if (validNum(totalAmount) && validNum(pricePerLitre) && !validNum(litres)) {
        litres = Number((totalAmount / pricePerLitre).toFixed(2));
      } else if (validNum(litres) && validNum(pricePerLitre) && !validNum(totalAmount)) {
        totalAmount = Number((litres * pricePerLitre).toFixed(2));
      }

      res.json({
        ...parsed,
        totalAmount: validNum(totalAmount) ? totalAmount : null,
        litres: validNum(litres) ? litres : null,
        pricePerLitre: validNum(pricePerLitre) ? pricePerLitre : null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to scan fuel pump.';
      const status = msg.includes('GEMINI_API_KEY')
        ? 500
        : msg.includes('timed out')
        ? 504
        : msg.includes('Invalid') || msg.includes('No image') || msg.includes('Unsupported') || msg.includes('too large')
        ? 400
        : 502;
      res.status(status).json({ error: msg });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  // Serve Android Digital Asset Links for full-screen PWABuilder / TWA APKs
  // (express.static ignores dotfiles like .well-known by default).
  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const envJson = process.env.ASSETLINKS_JSON?.trim();
    if (envJson) {
      try {
        res.type('application/json').json(JSON.parse(envJson));
        return;
      } catch {
        res.status(500).json({ error: 'ASSETLINKS_JSON is not valid JSON.' });
        return;
      }
    }
    const candidates = [
      path.join(distDir, '.well-known', 'assetlinks.json'),
      path.resolve(__dirname, 'public', '.well-known', 'assetlinks.json'),
    ];
    for (const file of candidates) {
      if (fs.existsSync(file)) {
        res.type('application/json').sendFile(file);
        return;
      }
    }
    res.status(404).json({ error: 'assetlinks.json not configured yet.' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Vite 8 still calls transport.connect() in @vite/client even when hmr/ws
    // are disabled in middlewareMode, which fails trying to reach port 24678.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const code = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          );
        res.type('application/javascript').send(code);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
