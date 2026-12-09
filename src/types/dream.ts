export type ExperienceCategory =
  | 'Dream'
  | 'Memory'
  | 'Emotion'
  | 'Imagination'
  | 'Something I cannot explain';

export type DreamMood =
  | 'Peaceful'
  | 'Nostalgic'
  | 'Magical'
  | 'Mysterious'
  | 'Sad'
  | 'Happy'
  | 'Dark'
  | 'Hopeful'
  | 'Calm';

export type MusicalScale =
  | 'lydian'
  | 'dorian'
  | 'pentatonic_minor'
  | 'pentatonic_major'
  | 'aeolian'
  | 'whole_tone'
  | 'hirajoshi';

export type DroneTimbre =
  | 'warm_pad'
  | 'glass_choir'
  | 'bowed_string'
  | 'tape_organ';

export type MelodyVoice =
  | 'felt_piano'
  | 'celesta_chime'
  | 'kalimba_pluck'
  | 'breath_flute';

export type AtmosphereType =
  | 'night_rain'
  | 'coastal_tide'
  | 'high_wind'
  | 'hearth_ember'
  | 'quiet_static'
  | 'deep_cave';

export interface AcousticBlueprint {
  scale: MusicalScale;
  rootMidi: number;
  droneTimbre: DroneTimbre;
  melodyVoice: MelodyVoice;
  atmosphere: AtmosphereType;
  tempoBpm: number;
  density: number;
  brightness: number;
  reverbDecay: number;
  detuneDrift: number;
  motifIntervals: number[];
  palette: {
    deep: string;
    mid: string;
    glow: string;
    accent: string;
  };
}

export interface DreamSoundscape {
  id: string;
  createdAt: string;
  category: ExperienceCategory;
  mood: DreamMood;
  promptText: string;
  title: string;
  atmosphereDescription: string;
  variationNumber: number;
  acoustic: AcousticBlueprint;
}

export interface LiveShapingState {
  density: number;
  brightness: number;
  reverbMix: number;
  atmosphereLevel: number;
}
