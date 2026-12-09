import type { DreamMood, DreamSoundscape, ExperienceCategory } from '../types/dream';

export const EXPERIENCE_CATEGORIES: ExperienceCategory[] = [
  'Dream',
  'Memory',
  'Emotion',
  'Imagination',
  'Something I cannot explain',
];

export const DREAM_MOODS: DreamMood[] = [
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

export const SAMPLE_SOUNDSCAPES: DreamSoundscape[] = [
  {
    id: 'sample-midnight-lanterns',
    createdAt: '2026-12-08T20:00:00.000Z',
    category: 'Dream',
    mood: 'Magical',
    promptText:
      'Floating above quiet violet clouds while distant chimes drift through warm starlight.',
    title: 'Lanterns Over Lavender Mist',
    atmosphereDescription:
      'Shimmering celesta chimes float over an airy glass choir and soft nocturnal rain, echoing a weightless dream.',
    variationNumber: 1,
    acoustic: {
      scale: 'lydian',
      rootMidi: 55,
      droneTimbre: 'glass_choir',
      melodyVoice: 'celesta_chime',
      atmosphere: 'night_rain',
      tempoBpm: 50,
      density: 0.44,
      brightness: 0.58,
      reverbDecay: 0.84,
      detuneDrift: 0.32,
      motifIntervals: [0, 2, 4, 6, 4, 1],
      palette: {
        deep: '#080B1C',
        mid: '#231647',
        glow: '#C4B5FD',
        accent: '#F4A9C8',
      },
    },
  },
  {
    id: 'sample-summer-train',
    createdAt: '2026-12-08T18:15:00.000Z',
    category: 'Memory',
    mood: 'Nostalgic',
    promptText:
      'Watching pink twilight fade from a train window on the way back home.',
    title: 'Twilight Through Train Glass',
    atmosphereDescription:
      'Warm tape-organ chords sway gently beneath muted felt piano notes and distant coastal air.',
    variationNumber: 1,
    acoustic: {
      scale: 'dorian',
      rootMidi: 50,
      droneTimbre: 'tape_organ',
      melodyVoice: 'felt_piano',
      atmosphere: 'coastal_tide',
      tempoBpm: 52,
      density: 0.42,
      brightness: 0.46,
      reverbDecay: 0.76,
      detuneDrift: 0.48,
      motifIntervals: [0, 2, 3, 5, 2, 0],
      palette: {
        deep: '#0C0A1E',
        mid: '#2B1B42',
        glow: '#B79CED',
        accent: '#F5A3C7',
      },
    },
  },
];
