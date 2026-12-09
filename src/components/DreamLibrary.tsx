import React, { useMemo, useState } from 'react';
import { Pause, Play, Trash2 } from 'lucide-react';
import type { DreamSoundscape } from '../types/dream';

interface DreamLibraryProps {
  library: DreamSoundscape[];
  playingId: string | null;
  onPlayToggle: (item: DreamSoundscape) => void;
  onOpenInStudio: (item: DreamSoundscape) => void;
  onDelete: (id: string) => void;
  onStartDreaming: () => void;
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return 'Saved';
  }
}

export function DreamLibrary({
  library,
  playingId,
  onPlayToggle,
  onOpenInStudio,
  onDelete,
  onStartDreaming,
}: DreamLibraryProps) {
  const [moodFilter, setMoodFilter] = useState<string>('All');

  const moods = useMemo(() => {
    const unique = Array.from(new Set(library.map((item) => item.mood)));
    return ['All', ...unique];
  }, [library]);

  const visibleItems = useMemo(() => {
    if (moodFilter === 'All') return library;
    return library.filter((item) => item.mood === moodFilter);
  }, [library, moodFilter]);

  return (
    <section className="mx-auto max-w-[1120px] px-6 py-12 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2 max-w-xl">
          <p className="text-xs font-medium tracking-wider uppercase text-[#C4B5FD]/80">
            Saved Soundscapes
          </p>
          <h2 className="font-serif text-4xl md:text-5xl font-medium text-[#FAF7FF]">
            My Dream Library
          </h2>
          <p className="text-sm md:text-base text-[#D5CEF0] leading-relaxed">
            Revisit the dreams, memories, and quiet feelings you turned into sound.
          </p>
        </div>

        {moods.length > 1 && (
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#141132] border border-[#C4B5FD]/20">
            {moods.map((mood) => (
              <button
                key={mood}
                type="button"
                onClick={() => setMoodFilter(mood)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  moodFilter === mood
                    ? 'bg-[#C4B5FD] text-[#080B1C]'
                    : 'text-[#D5CEF0] hover:text-white'
                }`}
              >
                {mood}
              </button>
            ))}
          </div>
        )}
      </div>

      {visibleItems.length === 0 ? (
        <div className="rounded-2xl border border-[#C4B5FD]/20 bg-[#12102B]/80 backdrop-blur-md p-10 text-center space-y-5">
          <div className="space-y-2">
            <h3 className="font-serif text-2xl text-[#FAF7FF]">
              Your Dream Library is waiting
            </h3>
            <p className="text-sm text-[#D5CEF0] max-w-md mx-auto">
              Create a dream soundscape and save it to build your personal collection of atmospheres.
            </p>
          </div>
          <button
            type="button"
            onClick={onStartDreaming}
            className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-medium rounded-lg bg-gradient-to-r from-[#D8B4FE] to-[#F4A9C8] text-[#090B1A] hover:opacity-95 transition-opacity whitespace-nowrap cursor-pointer"
          >
            Start Dreaming
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {visibleItems.map((item) => {
            const isPlaying = playingId === item.id;
            return (
              <article
                key={item.id}
                className="rounded-2xl border border-[#C4B5FD]/20 bg-[#12102B]/85 backdrop-blur-md p-6 flex flex-col justify-between gap-6"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-[#C4B5FD]/80 tabular-nums">
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.mood}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDate(item.createdAt)}</span>
                  </div>

                  <h3 className="font-serif text-2xl font-medium text-[#FAF7FF]">
                    {item.title}
                  </h3>

                  <p className="text-sm text-[#D5CEF0] leading-relaxed">
                    {item.atmosphereDescription}
                  </p>

                  <p className="text-xs italic text-[#C4B5FD]/70 line-clamp-2">
                    “{item.promptText}”
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 pt-4 border-t border-[#C4B5FD]/15">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onPlayToggle(item)}
                      className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isPlaying
                          ? 'bg-[#F4A9C8] text-[#090B1A]'
                          : 'bg-[#C4B5FD]/20 text-[#F4F1FA] border border-[#C4B5FD]/30 hover:bg-[#C4B5FD]/30'
                      }`}
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Play</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenInStudio(item)}
                      className="px-3.5 py-2 text-xs font-medium rounded-lg border border-[#C4B5FD]/20 text-[#D5CEF0] hover:text-white hover:border-[#C4B5FD]/50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Open in Studio
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    aria-label={`Delete ${item.title}`}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#C4B5FD]/20 text-[#C4B5FD]/75 hover:text-[#F4A9C8] hover:border-[#F4A9C8]/50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
