import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AcousticBlueprint,
  AtmosphereType,
  DreamMood,
  DroneTimbre,
  ExperienceCategory,
  MelodyVoice,
  MusicalScale,
} from './src/types/dream.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const VALID_CATEGORIES: ExperienceCategory[] = [
  'Dream',
  'Memory',
  'Emotion',
  'Imagination',
  'Something I cannot explain',
];

const VALID_MOODS: DreamMood[] = [
  'Peaceful',
  'Nostalgic',
  'Magical',
  'Mysterious',
  'Sad',
  'Happy',
  'Dark',
  'Hopeful',
  'Calm',
];

const VALID_SCALES: MusicalScale[] = [
  'lydian',
  'dorian',
  'pentatonic_minor',
  'pentatonic_major',
  'aeolian',
  'whole_tone',
  'hirajoshi',
];

const VALID_DRONES: DroneTimbre[] = [
  'warm_pad',
  'glass_choir',
  'bowed_string',
  'tape_organ',
];

const VALID_MELODIES: MelodyVoice[] = [
  'felt_piano',
  'celesta_chime',
  'kalimba_pluck',
  'breath_flute',
];

const VALID_ATMOSPHERES: AtmosphereType[] = [
  'night_rain',
  'coastal_tide',
  'high_wind',
  'hearth_ember',
  'quiet_static',
  'deep_cave',
];

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeHex(value: unknown, fallback: string): string {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return value.trim();
  }
  return fallback;
}

function normalizeBlueprint(raw: Record<string, unknown>): AcousticBlueprint {
  const acoustic = (raw.acoustic && typeof raw.acoustic === 'object'
    ? raw.acoustic
    : {}) as Record<string, unknown>;

  const scale = VALID_SCALES.includes(acoustic.scale as MusicalScale)
    ? (acoustic.scale as MusicalScale)
    : 'lydian';
  const droneTimbre = VALID_DRONES.includes(acoustic.droneTimbre as DroneTimbre)
    ? (acoustic.droneTimbre as DroneTimbre)
    : 'glass_choir';
  const melodyVoice = VALID_MELODIES.includes(acoustic.melodyVoice as MelodyVoice)
    ? (acoustic.melodyVoice as MelodyVoice)
    : 'celesta_chime';
  const atmosphere = VALID_ATMOSPHERES.includes(acoustic.atmosphere as AtmosphereType)
    ? (acoustic.atmosphere as AtmosphereType)
    : 'night_rain';

  const rawIntervals = Array.isArray(acoustic.motifIntervals)
    ? acoustic.motifIntervals
        .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
        .map((n) => Math.max(-3, Math.min(9, Math.round(n))))
        .slice(0, 7)
    : [];

  const motifIntervals =
    rawIntervals.length >= 4 ? rawIntervals : [0, 2, 4, 3, 1];

  const rawPalette = (acoustic.palette && typeof acoustic.palette === 'object'
    ? acoustic.palette
    : {}) as Record<string, unknown>;

  return {
    scale,
    rootMidi: Math.round(clamp(acoustic.rootMidi, 45, 65, 54)),
    droneTimbre,
    melodyVoice,
    atmosphere,
    tempoBpm: Math.round(clamp(acoustic.tempoBpm, 38, 76, 52)),
    density: clamp(acoustic.density, 0.2, 0.85, 0.45),
    brightness: clamp(acoustic.brightness, 0.2, 0.85, 0.52),
    reverbDecay: clamp(acoustic.reverbDecay, 0.4, 0.95, 0.78),
    detuneDrift: clamp(acoustic.detuneDrift, 0.1, 0.8, 0.35),
    motifIntervals,
    palette: {
      deep: sanitizeHex(rawPalette.deep, '#090D22'),
      mid: sanitizeHex(rawPalette.mid, '#24184E'),
      glow: sanitizeHex(rawPalette.glow, '#A78BFA'),
      accent: sanitizeHex(rawPalette.accent, '#F4A9C8'),
    },
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/dream/compose', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        category?: unknown;
        mood?: unknown;
        promptText?: unknown;
        variationNumber?: unknown;
      };

      const category = VALID_CATEGORIES.includes(body.category as ExperienceCategory)
        ? (body.category as ExperienceCategory)
        : 'Dream';

      const mood = VALID_MOODS.includes(body.mood as DreamMood)
        ? (body.mood as DreamMood)
        : 'Peaceful';

      const promptText =
        typeof body.promptText === 'string'
          ? body.promptText.trim().slice(0, 1500)
          : '';

      const variationNumber =
        typeof body.variationNumber === 'number' && Number.isFinite(body.variationNumber)
          ? Math.max(1, Math.round(body.variationNumber))
          : 1;

      if (!promptText) {
        return res.status(400).json({
          error:
            'Please write a thought, dream, or feeling first—even a few words are enough.',
        });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: 'GEMINI_API_KEY is not configured on the server.',
        });
      }

      const variationHint =
        variationNumber > 1
          ? `This is alternative interpretation #${variationNumber}. Choose a fresh musical scale, different melody voice or drone timbre, and a new poetic title while staying true to the same core emotion.`
          : 'Create the primary atmospheric interpretation.';

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          `Experience Type: ${category}`,
          `Chosen Mood: ${mood}`,
          `User's Expression: "${promptText}"`,
          variationHint,
        ].join('\n'),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: [
            'You are Dreamer AI, an imaginative soundscape composer inspired by ambient music and Google Magenta.',
            'You read the user’s incomplete thoughts, dreams, memories, or unspoken feelings alongside their chosen mood and experience type, and translate them into a cohesive acoustic blueprint.',
            'Return:',
            '- title: a vivid, poetic 2-5 word title for this soundscape.',
            '- atmosphereDescription: a 2-sentence description explaining the sonic atmosphere (its harmonic mood, textures, and how it echoes what the user shared).',
            '- acoustic: musical parameters tailored to their exact mood and text:',
            '  - Peaceful / Calm: slower tempo (40-54 BPM), pentatonic_major or lydian, felt_piano or breath_flute, soft rain or coastal tide.',
            '  - Nostalgic: dorian or pentatonic_major, tape_organ or warm_pad, felt_piano or kalimba_pluck.',
            '  - Magical / Hopeful: lydian or pentatonic_major, glass_choir, celesta_chime, gentle shimmer.',
            '  - Mysterious / Dark: aeolian, whole_tone, or hirajoshi, lower rootMidi (45-54), bowed_string, deep_cave or high_wind.',
            '  - Sad: aeolian or pentatonic_minor, felt_piano or bowed_string, night_rain, unhurried phrasing.',
            '  - Happy: pentatonic_major or lydian, brighter filter (0.6-0.8), lively gentle tempo (60-74 BPM), kalimba_pluck or celesta_chime.',
            '- palette: muted dreamy midnight/purple/lavender/soft-pink atmospheric hex colors matching the mood.',
          ].join(' '),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: 'Creative 2-5 word title for the soundscape.',
              },
              atmosphereDescription: {
                type: Type.STRING,
                description:
                  'A concise 1-2 sentence description explaining the atmosphere of this soundscape.',
              },
              acoustic: {
                type: Type.OBJECT,
                properties: {
                  scale: {
                    type: Type.STRING,
                    enum: VALID_SCALES,
                  },
                  rootMidi: {
                    type: Type.INTEGER,
                    description: 'Root MIDI note between 45 and 65.',
                  },
                  droneTimbre: {
                    type: Type.STRING,
                    enum: VALID_DRONES,
                  },
                  melodyVoice: {
                    type: Type.STRING,
                    enum: VALID_MELODIES,
                  },
                  atmosphere: {
                    type: Type.STRING,
                    enum: VALID_ATMOSPHERES,
                  },
                  tempoBpm: {
                    type: Type.INTEGER,
                    description: 'Ambient pulse between 38 and 76 BPM.',
                  },
                  density: {
                    type: Type.NUMBER,
                    description: 'Melodic density between 0.2 and 0.85.',
                  },
                  brightness: {
                    type: Type.NUMBER,
                    description: 'Filter warmth/brightness between 0.2 and 0.85.',
                  },
                  reverbDecay: {
                    type: Type.NUMBER,
                    description: 'Spatial reverb decay between 0.4 and 0.95.',
                  },
                  detuneDrift: {
                    type: Type.NUMBER,
                    description: 'Tape drift between 0.1 and 0.8.',
                  },
                  motifIntervals: {
                    type: Type.ARRAY,
                    items: { type: Type.INTEGER },
                    description: '4 to 6 scale degree offsets.',
                  },
                  palette: {
                    type: Type.OBJECT,
                    properties: {
                      deep: { type: Type.STRING },
                      mid: { type: Type.STRING },
                      glow: { type: Type.STRING },
                      accent: { type: Type.STRING },
                    },
                    required: ['deep', 'mid', 'glow', 'accent'],
                  },
                },
                required: [
                  'scale',
                  'rootMidi',
                  'droneTimbre',
                  'melodyVoice',
                  'atmosphere',
                  'tempoBpm',
                  'density',
                  'brightness',
                  'reverbDecay',
                  'detuneDrift',
                  'motifIntervals',
                  'palette',
                ],
              },
            },
            required: ['title', 'atmosphereDescription', 'acoustic'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(502).json({
          error: 'Gemini returned an empty response. Please try generating again.',
        });
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const acoustic = normalizeBlueprint(parsed);

      return res.json({
        title:
          typeof parsed.title === 'string' && parsed.title.trim()
            ? parsed.title.trim()
            : 'Starlight Over Still Water',
        atmosphereDescription:
          typeof parsed.atmosphereDescription === 'string' &&
          parsed.atmosphereDescription.trim()
            ? parsed.atmosphereDescription.trim()
            : 'Soft harmonic swells float across distant chimes and nocturnal air.',
        acoustic,
      });
    } catch (error) {
      console.error('Error composing dream soundscape:', error);
      const message =
        error instanceof Error ? error.message : 'Unable to generate soundscape.';
      return res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Dreamer AI listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
