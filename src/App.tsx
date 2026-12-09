import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Loader2,
  Play,
  Sparkles,
} from 'lucide-react';
import { soundEngine } from './audio/soundscapeEngine';
import { AudioPlayer } from './components/AudioPlayer';
import { DreamBackground } from './components/DreamBackground';
import { DreamLibrary } from './components/DreamLibrary';
import {
  DREAM_MOODS,
  EXPERIENCE_CATEGORIES,
  SAMPLE_SOUNDSCAPES,
} from './data/inspirations';
import type {
  DreamMood,
  DreamSoundscape,
  ExperienceCategory,
  LiveShapingState,
} from './types/dream';

type AppPage = 'home' | 'create' | 'player' | 'library';

const LIBRARY_STORAGE_KEY = 'dreamer_ai_library_v1';

function loadLibrary(): DreamSoundscape[] {
  try {
    const raw = localStorage.getItem(LIBRARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function buildShaping(item: DreamSoundscape): LiveShapingState {
  return {
    density: item.acoustic.density,
    brightness: item.acoustic.brightness,
    reverbMix: item.acoustic.reverbDecay,
    atmosphereLevel: 0.55,
  };
}

export default function App() {
  const [activePage, setActivePage] = useState<AppPage>('home');

  // Create Your Dream state
  const [category, setCategory] = useState<ExperienceCategory>('Dream');
  const [mood, setMood] = useState<DreamMood>('Peaceful');
  const [promptText, setPromptText] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  // Active Soundscape & Player Audio URL
  const [currentSoundscape, setCurrentSoundscape] = useState<DreamSoundscape>(
    SAMPLE_SOUNDSCAPES[0]
  );
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isRenderingAudio, setIsRenderingAudio] = useState(false);

  // My Dream Library state
  const [library, setLibrary] = useState<DreamSoundscape[]>(() => loadLibrary());
  const [libraryPlayingId, setLibraryPlayingId] = useState<string | null>(null);
  const libraryAudioRef = useRef<HTMLAudioElement | null>(null);
  const libraryUrlRef = useRef<string | null>(null);

  // Persist library
  useEffect(() => {
    try {
      localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(library));
    } catch {
      // Ignore storage quota errors
    }
  }, [library]);

  // Render stereo WAV for the active soundscape in Player view
  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    const renderAudio = async () => {
      setIsRenderingAudio(true);
      try {
        const blob = await soundEngine.exportWavBlob(
          currentSoundscape.acoustic,
          buildShaping(currentSoundscape),
          30
        );
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setAudioUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return createdUrl;
        });
      } catch {
        if (!cancelled) setAudioUrl(null);
      } finally {
        if (!cancelled) setIsRenderingAudio(false);
      }
    };

    renderAudio();

    return () => {
      cancelled = true;
    };
  }, [currentSoundscape]);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      if (libraryUrlRef.current) URL.revokeObjectURL(libraryUrlRef.current);
    };
  }, []);

  const stopLibraryPlayback = () => {
    if (libraryAudioRef.current) {
      libraryAudioRef.current.pause();
      libraryAudioRef.current.currentTime = 0;
    }
    setLibraryPlayingId(null);
  };

  const navigateTo = (page: AppPage) => {
    if (page !== 'library') {
      stopLibraryPlayback();
    }
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const requestSoundscape = async (variationNumber: number) => {
    setGenerateError(null);
    if (!promptText.trim()) {
      setGenerateError(
        'Write anything on your mind first—even a fragment or single image works.'
      );
      return;
    }

    setIsGenerating(true);
    try {
      const response = await fetch('/api/dream/compose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          mood,
          promptText: promptText.trim(),
          variationNumber,
        }),
      });

      const data = (await response.json()) as {
        title?: string;
        atmosphereDescription?: string;
        acoustic?: DreamSoundscape['acoustic'];
        error?: string;
      };

      if (!response.ok || !data.acoustic) {
        throw new Error(
          data.error || 'Could not generate your soundscape right now.'
        );
      }

      const generated: DreamSoundscape = {
        id: `dream-${Date.now()}-${variationNumber}`,
        createdAt: new Date().toISOString(),
        category,
        mood,
        promptText: promptText.trim(),
        title: data.title || 'Starlight Drift',
        atmosphereDescription:
          data.atmosphereDescription ||
          'Soft harmonic layers drifting through quiet midnight air.',
        variationNumber,
        acoustic: data.acoustic,
      };

      stopLibraryPlayback();
      setCurrentSoundscape(generated);
      setActivePage('player');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : 'Unable to connect to Dreamer AI.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await requestSoundscape(1);
  };

  const handleGenerateAnotherVersion = async () => {
    await requestSoundscape(currentSoundscape.variationNumber + 1);
  };

  const handleSaveToLibrary = () => {
    setLibrary((prev) => {
      if (prev.some((item) => item.id === currentSoundscape.id)) {
        return prev;
      }
      return [currentSoundscape, ...prev];
    });
  };

  const handleDeleteFromLibrary = (id: string) => {
    if (libraryPlayingId === id) {
      stopLibraryPlayback();
    }
    setLibrary((prev) => prev.filter((item) => item.id !== id));
  };

  const handlePlayLibraryItem = async (item: DreamSoundscape) => {
    const audioEl = libraryAudioRef.current;
    if (!audioEl) return;

    if (libraryPlayingId === item.id) {
      stopLibraryPlayback();
      return;
    }

    stopLibraryPlayback();
    setLibraryPlayingId(item.id);
    try {
      const blob = await soundEngine.exportWavBlob(
        item.acoustic,
        buildShaping(item),
        30
      );
      if (libraryUrlRef.current) {
        URL.revokeObjectURL(libraryUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(blob);
      libraryUrlRef.current = nextUrl;
      audioEl.src = nextUrl;
      await audioEl.play();
    } catch {
      setLibraryPlayingId(null);
    }
  };

  const handleOpenSampleOrSaved = (item: DreamSoundscape) => {
    stopLibraryPlayback();
    setCategory(item.category);
    setMood(item.mood);
    setPromptText(item.promptText);
    setCurrentSoundscape(item);
    setActivePage('player');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isCurrentSaved = library.some(
    (item) => item.id === currentSoundscape.id
  );

  return (
    <div className="relative min-h-screen text-[#F4F1FA]">
      <DreamBackground />

      {/* Hidden audio element for instant inline playback in My Dream Library */}
      <audio
        ref={libraryAudioRef}
        onEnded={() => setLibraryPlayingId(null)}
        className="hidden"
      />

      {/* Top Navigation Bar: Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 border-b border-[#C4B5FD]/15 bg-[#070A19]/75 backdrop-blur-md">
        <div className="mx-auto max-w-[1120px] px-6 py-4 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="inline-flex items-center gap-2.5 font-serif text-2xl font-medium tracking-tight text-[#FAF7FF] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="text-[#E9D5FF] shrink-0"
            >
              <path
                d="M15.5 3.5a8.5 8.5 0 1 0 5 15.36A7 7 0 0 1 15.5 3.5Z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M17 6v4M19 8h-4"
                stroke="#F4A9C8"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
            <span>Dreamer AI</span>
          </button>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#D5CEF0]"
          >
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'home'
                  ? 'text-[#FAF7FF] underline underline-offset-4 decoration-[#F4A9C8]'
                  : 'hover:text-white'
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigateTo('create')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'create'
                  ? 'text-[#FAF7FF] underline underline-offset-4 decoration-[#F4A9C8]'
                  : 'hover:text-white'
              }`}
            >
              Create Dream
            </button>
            <button
              type="button"
              onClick={() => navigateTo('player')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'player'
                  ? 'text-[#FAF7FF] underline underline-offset-4 decoration-[#F4A9C8]'
                  : 'hover:text-white'
              }`}
            >
              Sound Studio
            </button>
            <button
              type="button"
              onClick={() => navigateTo('library')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'library'
                  ? 'text-[#FAF7FF] underline underline-offset-4 decoration-[#F4A9C8]'
                  : 'hover:text-white'
              }`}
            >
              My Dream Library ({library.length})
            </button>
          </nav>

          <button
            type="button"
            onClick={() => navigateTo('create')}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-gradient-to-r from-[#D8B4FE] to-[#F4A9C8] text-[#090B1A] hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start Dreaming
          </button>
        </div>
      </header>

      {/* Mobile Navigation Strip */}
      <nav
        aria-label="Mobile Navigation"
        className="relative z-20 md:hidden flex items-center justify-around gap-2 px-4 py-2.5 border-b border-[#C4B5FD]/15 bg-[#0C0F24]/85 text-xs font-medium text-[#D5CEF0]"
      >
        <button
          type="button"
          onClick={() => navigateTo('home')}
          className={`py-1 whitespace-nowrap ${
            activePage === 'home' ? 'text-[#F4A9C8]' : ''
          }`}
        >
          Home
        </button>
        <button
          type="button"
          onClick={() => navigateTo('create')}
          className={`py-1 whitespace-nowrap ${
            activePage === 'create' ? 'text-[#F4A9C8]' : ''
          }`}
        >
          Create
        </button>
        <button
          type="button"
          onClick={() => navigateTo('player')}
          className={`py-1 whitespace-nowrap ${
            activePage === 'player' ? 'text-[#F4A9C8]' : ''
          }`}
        >
          Sound Studio
        </button>
        <button
          type="button"
          onClick={() => navigateTo('library')}
          className={`py-1 whitespace-nowrap ${
            activePage === 'library' ? 'text-[#F4A9C8]' : ''
          }`}
        >
          Library ({library.length})
        </button>
      </nav>

      <main className="relative z-10 min-h-[calc(100vh-140px)]">
        {/* 1. HOME PAGE */}
        {activePage === 'home' && (
          <section className="mx-auto max-w-[1120px] px-6 py-16 md:py-24 space-y-20">
            <div className="max-w-3xl mx-auto text-center space-y-8">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl border border-[#C4B5FD]/25 bg-[#141132]/80 mx-auto">
                <Sparkles className="w-7 h-7 text-[#F4A9C8]" aria-hidden="true" />
              </div>

              <div className="space-y-4">
                <p className="text-xs font-medium tracking-widest uppercase text-[#C4B5FD]">
                  Dreamer AI
                </p>
                <h1 className="font-serif text-5xl sm:text-6xl md:text-7xl font-medium leading-[1.08] text-[#FAF7FF]">
                  Turn your feelings into sound.
                </h1>
                <p className="font-serif italic text-xl sm:text-2xl text-[#E9D5FF]/90 leading-relaxed max-w-2xl mx-auto">
                  “Sometimes we cannot find the words for what we feel. Maybe we
                  can find the sound.”
                </p>
                <p className="text-sm sm:text-base text-[#C8C1E3] leading-relaxed max-w-xl mx-auto">
                  Write a dream, a passing memory, or an unspoken emotion—even
                  when it feels incomplete. Dreamer AI listens and composes an
                  atmosphere you can step inside.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => navigateTo('create')}
                  className="px-7 py-3.5 text-sm font-medium rounded-xl bg-gradient-to-r from-[#D8B4FE] to-[#F4A9C8] text-[#090B1A] hover:opacity-95 transition-opacity whitespace-nowrap cursor-pointer"
                >
                  Start Dreaming
                </button>

                <button
                  type="button"
                  onClick={() => navigateTo('library')}
                  className="px-6 py-3.5 text-sm font-medium rounded-xl border border-[#C4B5FD]/30 bg-[#141132]/75 text-[#F4F1FA] hover:border-[#C4B5FD]/70 transition-colors whitespace-nowrap cursor-pointer"
                >
                  My Dream Library ({library.length})
                </button>
              </div>
            </div>

            {/* Labeled Working Sample Soundscapes */}
            <div className="space-y-6 pt-8 border-t border-[#C4B5FD]/15">
              <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                <h2 className="font-serif text-2xl md:text-3xl font-medium text-[#FAF7FF]">
                  Sample Soundscapes
                </h2>
                <span className="text-xs text-[#C4B5FD]/75">
                  Pre-built interactive audio examples you can listen to right now
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {SAMPLE_SOUNDSCAPES.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleOpenSampleOrSaved(sample)}
                    className="text-left rounded-2xl border border-[#C4B5FD]/20 bg-[#12102B]/80 backdrop-blur-md p-6 hover:border-[#F4A9C8]/50 transition-colors flex flex-col justify-between gap-5 cursor-pointer"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2 text-xs text-[#C4B5FD]/80 tabular-nums">
                        <span>Sample Demo</span>
                        <span aria-hidden="true">·</span>
                        <span>{sample.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{sample.mood}</span>
                      </div>
                      <h3 className="font-serif text-2xl font-medium text-[#FAF7FF]">
                        {sample.title}
                      </h3>
                      <p className="text-sm text-[#D5CEF0] leading-relaxed">
                        {sample.atmosphereDescription}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-[#C4B5FD]/15 text-xs font-medium text-[#F4A9C8]">
                      <span>Open in Sound Studio</span>
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 2 & 3. CREATE YOUR DREAM + CHOOSE YOUR MOOD */}
        {activePage === 'create' && (
          <section className="mx-auto max-w-[860px] px-6 py-12 space-y-10">
            <div className="space-y-3">
              <p className="text-xs font-medium tracking-wider uppercase text-[#C4B5FD]/80">
                Create Your Dream
              </p>
              <h1 className="font-serif text-4xl md:text-5xl font-medium text-[#FAF7FF]">
                What is resting inside you right now?
              </h1>
              <p className="text-sm md:text-base text-[#D5CEF0] leading-relaxed">
                Select what best fits what you are carrying, write whatever comes
                to mind, and choose the mood that feels closest.
              </p>
            </div>

            <form
              onSubmit={handleGenerateSubmit}
              className="rounded-2xl border border-[#C4B5FD]/20 bg-[#12102B]/85 backdrop-blur-md p-6 md:p-8 space-y-8"
            >
              {/* Experience Type */}
              <div className="space-y-3">
                <span className="block text-sm font-medium text-[#E9D5FF]">
                  1. Choose what you are expressing
                </span>
                <div className="flex flex-wrap gap-2.5">
                  {EXPERIENCE_CATEGORIES.map((item) => {
                    const active = category === item;
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setCategory(item)}
                        aria-pressed={active}
                        className={`px-4 py-2.5 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-gradient-to-r from-[#D8B4FE] to-[#F4A9C8] text-[#090B1A] border-transparent'
                            : 'bg-[#181538]/90 text-[#E5E0F8] border-[#C4B5FD]/25 hover:border-[#C4B5FD]/60'
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Large Text Box */}
              <div className="space-y-3">
                <label
                  htmlFor="dream-input"
                  className="block text-sm font-medium text-[#E9D5FF]"
                >
                  2. Share your thoughts
                </label>
                <textarea
                  id="dream-input"
                  rows={5}
                  maxLength={1500}
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  placeholder="Close your eyes. What is on your mind? Write anything. It doesn't have to make sense."
                  className="w-full rounded-xl border border-[#C4B5FD]/25 bg-[#0B091D]/90 px-4 py-3.5 text-sm md:text-base text-[#FAF7FF] placeholder:text-[#A9A0CC]/70 leading-relaxed resize-y focus:outline-none focus:border-[#F4A9C8]"
                />
              </div>

              {/* Choose Your Mood */}
              <div className="space-y-3">
                <span className="block text-sm font-medium text-[#E9D5FF]">
                  3. Choose your mood
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                  {DREAM_MOODS.map((m) => {
                    const active = mood === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMood(m)}
                        aria-pressed={active}
                        className={`px-3 py-2.5 text-xs sm:text-sm font-medium rounded-lg border text-center transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[#C4B5FD]/25 text-[#FAF7FF] border-[#F4A9C8]'
                            : 'bg-[#181538]/80 text-[#D5CEF0] border-[#C4B5FD]/20 hover:border-[#C4B5FD]/50'
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>

              {generateError && (
                <p className="text-sm text-[#F4A9C8]" role="alert">
                  {generateError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-[#C4B5FD]/15">
                <span className="text-xs text-[#C4B5FD]/75">
                  Gemini AI interprets your text and mood into an original
                  soundscape
                </span>

                <button
                  type="submit"
                  disabled={isGenerating}
                  className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-medium rounded-xl bg-gradient-to-r from-[#D8B4FE] to-[#F4A9C8] text-[#090B1A] hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
                >
                  {isGenerating ? (
                    <>
                      <Loader2
                        className="w-4 h-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Generating Soundscape...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                      <span>Generate My Sound</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* 4. AI SOUND GENERATOR PLAYER VIEW */}
        {activePage === 'player' && (
          <section className="mx-auto max-w-[920px] px-6 py-12 space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => navigateTo('create')}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#D5CEF0] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Back to Create Dream</span>
              </button>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleSaveToLibrary}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    isCurrentSaved
                      ? 'bg-[#C4B5FD]/25 text-[#FAF7FF] border-[#C4B5FD]/50'
                      : 'bg-gradient-to-r from-[#D8B4FE] to-[#F4A9C8] text-[#090B1A] border-transparent hover:opacity-95'
                  }`}
                >
                  {isCurrentSaved ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Saved in My Dream Library</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Save to My Dream Library</span>
                    </>
                  )}
                </button>

                {isCurrentSaved && (
                  <button
                    type="button"
                    onClick={() => navigateTo('library')}
                    className="px-4 py-2 text-xs font-medium rounded-lg border border-[#C4B5FD]/25 text-[#E9D5FF] hover:border-[#C4B5FD]/60 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    View Library
                  </button>
                )}
              </div>
            </div>

            <AudioPlayer
              soundscape={currentSoundscape}
              audioUrl={audioUrl}
              isRenderingAudio={isRenderingAudio}
              onGenerateAnother={
                promptText.trim() ? handleGenerateAnotherVersion : undefined
              }
              isGeneratingAnother={isGenerating}
            />

            {generateError && (
              <p className="text-sm text-[#F4A9C8]" role="alert">
                {generateError}
              </p>
            )}

            <div className="rounded-2xl border border-[#C4B5FD]/15 bg-[#12102B]/65 p-6 space-y-2">
              <p className="text-xs font-medium text-[#C4B5FD]/75">
                What you shared
              </p>
              <p className="text-sm italic text-[#EAE4FB] leading-relaxed">
                “{currentSoundscape.promptText}”
              </p>
            </div>
          </section>
        )}

        {/* 5. MY DREAM LIBRARY */}
        {activePage === 'library' && (
          <DreamLibrary
            library={library}
            playingId={libraryPlayingId}
            onPlayToggle={handlePlayLibraryItem}
            onOpenInStudio={handleOpenSampleOrSaved}
            onDelete={handleDeleteFromLibrary}
            onStartDreaming={() => navigateTo('create')}
          />
        )}
      </main>

      <footer className="relative z-10 border-t border-[#C4B5FD]/15 bg-[#070A19]/80">
        <div className="mx-auto max-w-[1120px] px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#C4B5FD]/70">
          <p>
            Dreamer AI · Sometimes we cannot find the words for what we feel.
            Maybe we can find the sound.
          </p>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => navigateTo('create')}
              className="hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Create Dream
            </button>
            <button
              type="button"
              onClick={() => navigateTo('library')}
              className="hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              My Dream Library
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
