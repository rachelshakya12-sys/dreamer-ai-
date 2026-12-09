import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { DreamSoundscape } from '../types/dream';

interface AudioPlayerProps {
  soundscape: DreamSoundscape;
  audioUrl: string | null;
  isRenderingAudio: boolean;
  onGenerateAnother?: () => void;
  isGeneratingAnother?: boolean;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function AudioPlayer({
  soundscape,
  audioUrl,
  isRenderingAudio,
  onGenerateAnother,
  isGeneratingAnother = false,
}: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(30);
  const [volume, setVolume] = useState(0.82);
  const [muted, setMuted] = useState(false);

  // Reset player state when audioUrl changes
  useEffect(() => {
    const audio = audioRef.current;
    setIsPlaying(false);
    setCurrentTime(0);
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = muted ? 0 : volume;
    }
  }, [audioUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
  }, [volume, muted]);

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleReplay = async () => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    audio.currentTime = 0;
    setCurrentTime(0);
    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    setCurrentTime(next);
    if (audioRef.current) {
      audioRef.current.currentTime = next;
    }
  };

  const handleDownload = () => {
    if (!audioUrl) return;
    const a = document.createElement('a');
    const safeName = soundscape.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    a.href = audioUrl;
    a.download = `${safeName || 'dreamer-soundscape'}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const waveBars = 36;

  return (
    <div className="rounded-2xl border border-[#C4B5FD]/20 bg-[#12102B]/85 backdrop-blur-md p-6 md:p-8 space-y-6">
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          onTimeUpdate={() => {
            if (audioRef.current) setCurrentTime(audioRef.current.currentTime);
          }}
          onLoadedMetadata={() => {
            if (audioRef.current && Number.isFinite(audioRef.current.duration)) {
              setDuration(audioRef.current.duration);
            }
          }}
          onEnded={() => setIsPlaying(false)}
        />
      )}

      {/* Title & Metadata */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#C4B5FD]/80 tabular-nums">
          <span>{soundscape.category}</span>
          <span aria-hidden="true">·</span>
          <span>{soundscape.mood}</span>
          <span aria-hidden="true">·</span>
          <span>{soundscape.acoustic.tempoBpm} BPM</span>
          <span aria-hidden="true">·</span>
          <span>Version {soundscape.variationNumber}</span>
        </div>

        <h3 className="font-serif text-3xl md:text-4xl font-medium text-[#FAF7FF]">
          {soundscape.title}
        </h3>

        <p className="text-sm md:text-base text-[#DDD6F3] leading-relaxed">
          {soundscape.atmosphereDescription}
        </p>
      </div>

      {/* Subtle Reactive Harmonic Waveform Strip */}
      <div
        className="relative h-20 rounded-xl border border-[#C4B5FD]/15 px-4 flex items-center justify-between gap-1 overflow-hidden"
        style={{
          background: `linear-gradient(120deg, ${soundscape.acoustic.palette.deep}CC, ${soundscape.acoustic.palette.mid}AA)`,
        }}
        aria-hidden="true"
      >
        {Array.from({ length: waveBars }, (_, idx) => {
          const progressRatio = duration > 0 ? currentTime / duration : 0;
          const barRatio = idx / waveBars;
          const passed = barRatio <= progressRatio;
          const baseH =
            22 +
            Math.sin(idx * 0.55 + soundscape.variationNumber) * 18 +
            Math.cos(idx * 0.3) * 10;
          const activeLift = isPlaying
            ? Math.sin(currentTime * 3.5 + idx * 0.7) * 14
            : 0;
          const heightPct = Math.max(16, Math.min(88, baseH + activeLift));

          return (
            <div
              key={idx}
              className="flex-1 rounded-full transition-all duration-200"
              style={{
                height: `${heightPct}%`,
                backgroundColor: passed ? '#F4A9C8' : 'rgba(196, 181, 253, 0.32)',
              }}
            />
          );
        })}
      </div>

      {/* Scrubber & Time */}
      <div className="space-y-2">
        <input
          type="range"
          min={0}
          max={duration || 30}
          step={0.1}
          value={currentTime}
          onChange={handleSeek}
          disabled={!audioUrl || isRenderingAudio}
          aria-label="Seek soundscape timeline"
          className="dream-slider w-full cursor-pointer"
        />
        <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#C4B5FD]/75">
          <span>{formatTime(currentTime)}</span>
          <span>{isRenderingAudio ? 'Rendering audio...' : formatTime(duration)}</span>
        </div>
      </div>

      {/* Transport & Volume Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={!audioUrl || isRenderingAudio}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-gradient-to-r from-[#D8B4FE] to-[#F4A9C8] text-[#090B1A] hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            {isPlaying ? (
              <>
                <Pause className="w-4 h-4" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>Play</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleReplay}
            disabled={!audioUrl || isRenderingAudio}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-[#C4B5FD]/25 bg-[#1B173D]/80 text-[#F4F1FA] hover:border-[#C4B5FD]/60 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <span>Replay</span>
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={!audioUrl || isRenderingAudio}
            aria-label="Download WAV audio"
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium rounded-lg border border-[#C4B5FD]/25 bg-[#1B173D]/80 text-[#F4F1FA] hover:border-[#C4B5FD]/60 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>WAV</span>
          </button>
        </div>

        {/* Volume Controls */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMuted((prev) => !prev)}
            aria-label={muted ? 'Unmute volume' : 'Mute volume'}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#C4B5FD]/20 text-[#E9D5FF] hover:border-[#C4B5FD]/50 transition-colors cursor-pointer"
          >
            {muted || volume === 0 ? (
              <VolumeX className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => {
              const val = Number(e.target.value);
              setVolume(val);
              if (val > 0 && muted) setMuted(false);
            }}
            aria-label="Volume"
            className="dream-slider w-28 cursor-pointer"
          />
        </div>
      </div>

      {/* Transparent Labeling & Generate Another Version */}
      <div className="pt-4 border-t border-[#C4B5FD]/15 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <p className="text-xs text-[#C4B5FD]/75 leading-relaxed max-w-xl">
          Interactive Synth Soundscape: your words and mood are interpreted by Gemini AI into a custom musical arrangement and synthesized as stereo audio in your browser.
        </p>

        {onGenerateAnother && (
          <button
            type="button"
            onClick={onGenerateAnother}
            disabled={isGeneratingAnother}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-[#F4A9C8]/40 bg-[#F4A9C8]/10 text-[#FBCFE8] hover:bg-[#F4A9C8]/20 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <span>
              {isGeneratingAnother
                ? 'Creating Another Version...'
                : 'Generate Another Version'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
