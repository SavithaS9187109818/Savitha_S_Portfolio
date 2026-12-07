import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Disc3,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { isJsonResponse, loadCachedFiles } from '../utils/storage';

interface TrackInfo {
  id: string;
  name: string;
  description: string;
  badge: string;
  tempo: number;
  url?: string;
}

const BUILTIN_TRACKS: TrackInfo[] = [
  {
    id: 'dreamy_atmosphere',
    name: 'Dreamy Synth Atmosphere',
    description: 'Lush wide analog pads, shimmer echo & floating melody',
    badge: 'Ambient',
    tempo: 66,
  },
  {
    id: 'warm_melody',
    name: 'Warm Piano Melody',
    description: 'Soft Rhodes electric keys & lyrical singing melody',
    badge: 'Keys',
    tempo: 74,
  },
  {
    id: 'starlight_chime',
    name: 'Starlight Chime Echoes',
    description: 'Sparkling celesta echoes & serene harmonic wash',
    badge: 'Chime',
    tempo: 70,
  },
  {
    id: 'coding_lofi',
    name: 'Lo-Fi Midnight Keys',
    description: 'Soulful jazz chords & warm late-night focus groove',
    badge: 'Lo-Fi',
    tempo: 80,
  },
  {
    id: 'zen_space',
    name: 'Zen Deep Atmosphere',
    description: 'Calm meditative ambient chords & soft harmonic bells',
    badge: 'Zen',
    tempo: 60,
  },
];

interface SynthPattern {
  style: 'dreamy' | 'piano' | 'chime' | 'lofi' | 'zen';
  chords: number[][];
  bass: number[];
  melody: (number | null)[];
  shimmer: (number | null)[];
}

const TRACK_PATTERNS: Record<string, SynthPattern> = {
  dreamy_atmosphere: {
    style: 'dreamy',
    chords: [
      [174.61, 220, 261.63, 329.63, 392],
      [130.81, 196, 246.94, 293.66, 329.63],
      [110, 164.81, 220, 246.94, 329.63],
      [196, 246.94, 293.66, 329.63, 440],
    ],
    bass: [87.31, 65.41, 110, 98],
    melody: [
      523.25, null, null, 659.25, 587.33, null, 523.25, null,
      493.88, null, null, 587.33, 523.25, null, 392, null,
      440, null, null, 523.25, 493.88, null, 440, 392,
      440, null, 493.88, null, 587.33, null, 523.25, null,
    ],
    shimmer: [
      null, null, 783.99, null, null, 1046.5, null, null,
      null, null, 783.99, null, null, 987.77, null, null,
      null, null, 659.25, null, null, 880, null, null,
      null, null, 783.99, null, null, 987.77, null, null,
    ],
  },
  warm_melody: {
    style: 'piano',
    chords: [
      [261.63, 329.63, 392, 493.88],
      [220, 261.63, 329.63, 392],
      [174.61, 220, 261.63, 329.63],
      [196, 246.94, 293.66, 329.63],
    ],
    bass: [130.81, 110, 87.31, 98],
    melody: [
      659.25, null, 587.33, 523.25, 493.88, null, 392, 523.25,
      587.33, null, 523.25, 440, 392, null, 329.63, 440,
      523.25, null, 659.25, 587.33, 523.25, null, 440, 392,
      440, null, 493.88, 587.33, 523.25, null, 392, null,
    ],
    shimmer: Array(32).fill(null) as (number | null)[],
  },
  starlight_chime: {
    style: 'chime',
    chords: [
      [196, 246.94, 293.66, 369.99],
      [164.81, 196, 246.94, 369.99],
      [130.81, 196, 246.94, 293.66],
      [146.83, 220, 246.94, 369.99],
    ],
    bass: [98, 82.41, 130.81, 146.83],
    melody: [
      587.33, null, 739.99, null, 659.25, null, 587.33, null,
      493.88, null, 587.33, 659.25, 587.33, null, 493.88, null,
      392, null, 493.88, 587.33, 659.25, null, 587.33, 493.88,
      440, null, 587.33, null, 739.99, null, 587.33, null,
    ],
    shimmer: [
      null, 987.77, null, 1174.66, null, null, 987.77, null,
      null, 783.99, null, 987.77, null, null, 783.99, null,
      null, 783.99, null, 987.77, null, null, 783.99, null,
      null, 880, null, 1174.66, null, null, 880, null,
    ],
  },
  coding_lofi: {
    style: 'lofi',
    chords: [
      [293.66, 349.23, 440, 523.25],
      [196, 246.94, 329.63, 349.23],
      [261.63, 329.63, 392, 493.88],
      [220, 261.63, 329.63, 392],
    ],
    bass: [146.83, 98, 130.81, 110],
    melody: [
      659.25, null, 587.33, 523.25, 440, null, 523.25, null,
      587.33, null, 523.25, 493.88, 392, null, 440, 493.88,
      523.25, null, 493.88, 440, 392, null, 329.63, 392,
      440, null, 523.25, 587.33, 523.25, null, 440, null,
    ],
    shimmer: Array(32).fill(null) as (number | null)[],
  },
  zen_space: {
    style: 'zen',
    chords: [
      [130.81, 196, 246.94, 293.66, 329.63],
      [110, 164.81, 220, 246.94, 329.63],
    ],
    bass: [65.41, 55],
    melody: [
      523.25, null, null, 659.25, 587.33, null, null, 493.88,
      440, null, null, 523.25, 493.88, null, null, 392,
    ],
    shimmer: [
      null, null, 783.99, null, null, null, 987.77, null,
      null, null, 659.25, null, null, null, 783.99, null,
    ],
  },
};

const synthBlobCache = new Map<string, string>();
const TWO_PI = Math.PI * 2;

function getSynthWavUrl(trackId: string): string {
  const cached = synthBlobCache.get(trackId);
  if (cached) return cached;

  const track = BUILTIN_TRACKS.find((t) => t.id === trackId) || BUILTIN_TRACKS[0];
  const pattern = TRACK_PATTERNS[track.id] || TRACK_PATTERNS.dreamy_atmosphere;
  const sampleRate = 44100;
  const stepDur = 60 / track.tempo / 2;
  const steps = pattern.melody.length;
  const totalSamples = Math.floor(sampleRate * stepDur * steps);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const addStereo = (idx: number, lVal: number, rVal: number) => {
    const wrapped = idx % totalSamples;
    left[wrapped] += lVal;
    right[wrapped] += rVal;
  };

  for (let step = 0; step < steps; step += 1) {
    const startSample = Math.floor(step * stepDur * sampleRate);
    const barIdx = Math.floor(step / 8) % pattern.chords.length;
    const stepInBar = step % 8;
    const chord = pattern.chords[barIdx];
    const bassFreq = pattern.bass[barIdx % pattern.bass.length];

    if (stepInBar === 0) {
      const durSec = stepDur * 8.9;
      const len = Math.floor(durSec * sampleRate);
      const pans = [-0.55, -0.25, 0, 0.25, 0.55];
      chord.forEach((freq, voiceIdx) => {
        const delaySamples = Math.floor((pattern.style === 'chime' ? voiceIdx * 0.055 : voiceIdx * 0.03) * sampleRate);
        const pan = pans[voiceIdx % pans.length];
        const lGain = Math.cos(((pan + 1) * Math.PI) / 4);
        const rGain = Math.sin(((pan + 1) * Math.PI) / 4);
        const amp = pattern.style === 'dreamy' || pattern.style === 'zen' ? 0.115 : 0.095;
        for (let i = 0; i < len; i += 1) {
          const t = i / sampleRate;
          const env = Math.sin(Math.PI * (i / len)) ** 0.72 * amp;
          const osc1 = Math.sin(TWO_PI * freq * 0.998 * t);
          const osc2 = Math.sin(TWO_PI * freq * 1.002 * t);
          const harmonic = Math.sin(TWO_PI * freq * 2 * t) * 0.14;
          const sample = ((osc1 + osc2) * 0.5 + harmonic) * env;
          addStereo(startSample + delaySamples + i, sample * lGain, sample * rGain);
        }
      });
    }

    if (stepInBar === 0 || (pattern.style === 'lofi' && stepInBar === 4)) {
      const durSec = pattern.style === 'lofi' ? stepDur * 3.8 : stepDur * 7.8;
      const len = Math.floor(durSec * sampleRate);
      const atk = 3528;
      for (let i = 0; i < len; i += 1) {
        const t = i / sampleRate;
        const env = (i < atk ? i / atk : 1) * (1 - i / len) ** 1.4 * 0.28;
        const sample = (Math.sin(TWO_PI * bassFreq * t) + 0.14 * Math.sin(TWO_PI * bassFreq * 2 * t)) * env;
        addStereo(startSample + i, sample * 0.71, sample * 0.71);
      }
    }

    const melFreq = pattern.melody[step];
    if (melFreq !== null) {
      const durSec = pattern.melody[(step + 1) % steps] === null ? stepDur * 3.4 : stepDur * 2;
      const len = Math.floor(durSec * sampleRate);
      const pan = step % 4 < 2 ? -0.25 : 0.25;
      const lGain = Math.cos(((pan + 1) * Math.PI) / 4);
      const rGain = Math.sin(((pan + 1) * Math.PI) / 4);
      const amp = pattern.style === 'dreamy' ? 0.27 : 0.29;
      for (let i = 0; i < len; i += 1) {
        const t = i / sampleRate;
        const atk = i < 793 ? i / 793 : 1;
        const dec = Math.exp(-t * 2.1) * (1 - i / len) ** 0.45;
        const overtoneEnv = Math.exp(-t * 4.5);
        const sample =
          (Math.sin(TWO_PI * melFreq * t) +
            0.26 * overtoneEnv * Math.sin(TWO_PI * melFreq * 2 * t) +
            0.08 * Math.exp(-t * 7.5) * Math.sin(TWO_PI * melFreq * 3 * t)) *
          atk *
          dec *
          amp;
        addStereo(startSample + i, sample * lGain, sample * rGain);
      }
    }

    const shimFreq = pattern.shimmer[step];
    if (shimFreq !== null) {
      const len = Math.floor(stepDur * 2.9 * sampleRate);
      const pan = step % 2 === 0 ? 0.42 : -0.42;
      const lGain = Math.cos(((pan + 1) * Math.PI) / 4);
      const rGain = Math.sin(((pan + 1) * Math.PI) / 4);
      for (let i = 0; i < len; i += 1) {
        const t = i / sampleRate;
        const atk = i < 661 ? i / 661 : 1;
        const dec = Math.exp(-t * 2.8) * (1 - i / len) ** 0.5;
        const sample = (Math.sin(TWO_PI * shimFreq * t) + 0.16 * Math.sin(TWO_PI * shimFreq * 2 * t)) * atk * dec * 0.105;
        addStereo(startSample + i, sample * lGain, sample * rGain);
      }
    }

    if (pattern.style === 'lofi' && (stepInBar === 0 || stepInBar === 4)) {
      const kickLen = 7056;
      let phase = 0;
      for (let i = 0; i < kickLen; i += 1) {
        const prog = i / kickLen;
        const freq = 88 * (42 / 88) ** Math.min(1, prog * 1.4);
        phase += (TWO_PI * freq) / sampleRate;
        const env = (1 - prog) ** 2.2 * 0.24;
        const sample = Math.sin(phase) * env;
        addStereo(startSample + i, sample * 0.71, sample * 0.71);
      }
    }
  }

  const tapsL = [
    { delay: 3131, gain: 0.22 },
    { delay: 6570, gain: 0.16 },
    { delay: 11598, gain: 0.12 },
    { delay: 16890, gain: 0.09 },
    { delay: 23858, gain: 0.06 },
  ];
  const tapsR = [
    { delay: 3924, gain: 0.22 },
    { delay: 7893, gain: 0.16 },
    { delay: 12921, gain: 0.12 },
    { delay: 19007, gain: 0.09 },
    { delay: 26768, gain: 0.06 },
  ];

  const outL = new Float32Array(totalSamples);
  const outR = new Float32Array(totalSamples);
  let lpL = 0;
  let lpR = 0;

  for (let i = 0; i < totalSamples; i += 1) {
    let dryL = left[i] * 0.85;
    let dryR = right[i] * 0.85;
    for (let tIdx = 0; tIdx < tapsL.length; tIdx += 1) {
      const idxL = (i - tapsL[tIdx].delay + totalSamples) % totalSamples;
      const idxR = (i - tapsR[tIdx].delay + totalSamples) % totalSamples;
      dryL += left[idxL] * tapsL[tIdx].gain * 0.7 + right[idxR] * tapsL[tIdx].gain * 0.3;
      dryR += right[idxR] * tapsR[tIdx].gain * 0.7 + left[idxL] * tapsR[tIdx].gain * 0.3;
    }
    lpL = lpL * 0.32 + dryL * 0.68;
    lpR = lpR * 0.32 + dryR * 0.68;
    outL[i] = Math.tanh(lpL * 1.15);
    outR[i] = Math.tanh(lpR * 1.15);
  }

  let peak = 0.001;
  for (let i = 0; i < totalSamples; i += 1) {
    const aL = Math.abs(outL[i]);
    const aR = Math.abs(outR[i]);
    if (aL > peak) peak = aL;
    if (aR > peak) peak = aR;
  }

  const norm = 0.88 / peak;
  const dataBytes = totalSamples * 4;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  let pos = 44;
  for (let i = 0; i < totalSamples; i += 1) {
    const sL = Math.max(-1, Math.min(1, outL[i] * norm));
    const sR = Math.max(-1, Math.min(1, outR[i] * norm));
    view.setInt16(pos, sL < 0 ? sL * 32768 : sL * 32767, true);
    view.setInt16(pos + 2, sR < 0 ? sR * 32768 : sR * 32767, true);
    pos += 4;
  }

  const blob = new Blob([buf], { type: 'audio/wav' });
  const objectUrl = URL.createObjectURL(blob);
  synthBlobCache.set(trackId, objectUrl);
  return objectUrl;
}

export function MusicPlayer() {
  const [expanded, setExpanded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [selectedId, setSelectedId] = useState(() => {
    try {
      const saved = localStorage.getItem('selected_music_track_v3');
      if (saved && (BUILTIN_TRACKS.some((t) => t.id === saved) || saved.startsWith('upload-'))) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'dreamy_atmosphere';
  });
  const [volume, setVolume] = useState(() => {
    try {
      const saved = localStorage.getItem('music_player_volume_v3');
      if (saved !== null) {
        const parsed = parseFloat(saved);
        if (!Number.isNaN(parsed)) return Math.max(0, Math.min(1, parsed));
      }
    } catch {
      // ignore
    }
    return 1;
  });
  const [customTracks, setCustomTracks] = useState<TrackInfo[]>([]);
  const [bars, setBars] = useState([36, 68, 48, 82, 54, 70]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const userPausedRef = useRef(false);
  const playingRef = useRef(false);
  const volumeRef = useRef(volume);
  const selectedIdRef = useRef(selectedId);
  const allTracksRef = useRef<TrackInfo[]>(BUILTIN_TRACKS);

  const allTracks = [...BUILTIN_TRACKS, ...customTracks];
  const currentTrack = allTracks.find((t) => t.id === selectedId) || BUILTIN_TRACKS[0];
  const volumePercent = Math.round(volume * 100);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    volumeRef.current = volume;
    if (audioRef.current) {
      audioRef.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [volume]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    allTracksRef.current = [...BUILTIN_TRACKS, ...customTracks];
  }, [customTracks]);

  useEffect(() => {
    if (!playing) return;
    const intervalMs = Math.max(220, Math.round((60 / currentTrack.tempo / 2) * 1000));
    const timer = window.setInterval(() => {
      setBars([
        Math.floor(Math.random() * 52) + 32,
        Math.floor(Math.random() * 64) + 30,
        Math.floor(Math.random() * 58) + 34,
        Math.floor(Math.random() * 70) + 26,
        Math.floor(Math.random() * 56) + 30,
        Math.floor(Math.random() * 62) + 28,
      ]);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [playing, currentTrack.tempo]);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) {
      const audio = new Audio();
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = Math.max(0, Math.min(1, volumeRef.current));
      audio.onplay = () => setPlaying(true);
      audio.onpause = () => setPlaying(false);
      audioRef.current = audio;
    }
    return audioRef.current;
  }, []);

  useEffect(() => {
    if (!currentTrack.url) {
      getSynthWavUrl(currentTrack.id);
    }
  }, [currentTrack.id, currentTrack.url]);

  const pauseAudio = useCallback(() => {
    if (audioRef.current) audioRef.current.pause();
    setPlaying(false);
  }, []);

  const playTrack = useCallback(
    (track: TrackInfo): Promise<boolean> => {
      const audio = ensureAudio();
      const src = track.url || getSynthWavUrl(track.id);
      if (audio.src !== src) {
        audio.src = src;
      }
      audio.volume = Math.max(0, Math.min(1, volumeRef.current));
      audio.muted = volumeRef.current === 0;
      const playPromise = audio.play();
      if (playPromise) {
        return playPromise
          .then(() => {
            setPlaying(true);
            return true;
          })
          .catch(() => {
            if (track.url) {
              audio.src = getSynthWavUrl('dreamy_atmosphere');
              return audio
                .play()
                .then(() => {
                  setPlaying(true);
                  return true;
                })
                .catch(() => {
                  setPlaying(false);
                  return false;
                });
            }
            setPlaying(false);
            return false;
          });
      }
      setPlaying(!audio.paused);
      return Promise.resolve(!audio.paused);
    },
    [ensureAudio]
  );

  const loadCustomTracks = useCallback(async () => {
    const files = [...(await loadCachedFiles())];
    try {
      const res = await fetch(`/api/downloads?_t=${Date.now()}`, { cache: 'no-store' });
      if (isJsonResponse(res)) {
        const remote = (await res.json()) as { filename: string; url: string }[];
        for (const item of remote) {
          const existingIdx = files.findIndex((f) => f.filename === item.filename);
          if (existingIdx === -1) {
            files.push({ ...item, size: 0, uploadedAt: '' });
          }
        }
      }
    } catch {
      // ignore network errors
    }
    const audioFiles = files.filter((f) => /\.(mp3|wav|m4a|ogg|mpeg)$/i.test(f.filename));
    setCustomTracks(
      audioFiles.map((f) => ({
        id: `upload-${f.filename}`,
        name: f.filename.replace(/_/g, ' ').replace(/\.[^/.]+$/, ''),
        description: 'Admin uploaded custom soundtrack',
        badge: 'Custom',
        tempo: 80,
        url: f.url,
      }))
    );
  }, []);

  useEffect(() => {
    loadCustomTracks();
    const onFilesUpdated = () => {
      loadCustomTracks();
    };
    window.addEventListener('portfolio-files-updated', onFilesUpdated);

    const tryAutoPlay = () => {
      if (userPausedRef.current || playingRef.current) return;
      const track = allTracksRef.current.find((t) => t.id === selectedIdRef.current) || BUILTIN_TRACKS[0];
      playTrack(track).then((ok) => {
        if (ok) {
          window.removeEventListener('click', onFirstInteraction);
          window.removeEventListener('touchend', onFirstInteraction);
          window.removeEventListener('keydown', onFirstInteraction);
        }
      });
    };

    const onFirstInteraction = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('[data-audio-player-root]')) return;
      tryAutoPlay();
    };

    tryAutoPlay();
    window.addEventListener('click', onFirstInteraction, { passive: true });
    window.addEventListener('touchend', onFirstInteraction, { passive: true });
    window.addEventListener('keydown', onFirstInteraction, { passive: true });

    return () => {
      window.removeEventListener('portfolio-files-updated', onFilesUpdated);
      window.removeEventListener('click', onFirstInteraction);
      window.removeEventListener('touchend', onFirstInteraction);
      window.removeEventListener('keydown', onFirstInteraction);
      pauseAudio();
    };
  }, [loadCustomTracks, playTrack, pauseAudio]);

  const togglePlay = () => {
    if (playing) {
      userPausedRef.current = true;
      pauseAudio();
    } else {
      userPausedRef.current = false;
      playTrack(currentTrack);
    }
  };

  const selectTrack = (trackId: string) => {
    setSelectedId(trackId);
    try {
      localStorage.setItem('selected_music_track_v3', trackId);
    } catch {
      // ignore
    }
    const target = allTracks.find((t) => t.id === trackId) || BUILTIN_TRACKS[0];
    userPausedRef.current = false;
    playTrack(target);
  };

  const stepTrack = (delta: number) => {
    if (allTracks.length === 0) return;
    const idx = allTracks.findIndex((t) => t.id === currentTrack.id);
    const nextIdx = (idx + delta + allTracks.length) % allTracks.length;
    selectTrack(allTracks[nextIdx].id);
  };

  const updateVolume = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    setVolume(clamped);
    try {
      localStorage.setItem('music_player_volume_v3', String(clamped));
    } catch {
      // ignore
    }
    if (audioRef.current) {
      audioRef.current.volume = clamped;
      audioRef.current.muted = clamped === 0;
    }
  };

  return (
    <div
      data-audio-player-root="true"
      className={`fixed bottom-3 right-3 sm:bottom-5 sm:right-5 print:hidden ${expanded ? 'z-50' : 'z-40'}`}
    >
      <div
        className={`relative overflow-hidden rounded-2xl border bg-[#080a12]/92 shadow-[0_22px_55px_rgba(0,0,0,0.78)] backdrop-blur-2xl transition-all duration-300 ${
          playing
            ? 'border-indigo-400/40 shadow-[0_20px_55px_rgba(79,70,229,0.28)]'
            : 'border-white/12'
        } ${expanded ? 'w-[calc(100vw-1.5rem)] max-w-[340px]' : 'w-auto sm:w-[340px]'}`}
      >
        <div
          aria-hidden="true"
          className={`h-[2px] w-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-teal-400 transition-opacity duration-500 ${
            playing ? 'opacity-100' : 'opacity-30'
          }`}
        />

        <div className="flex items-center justify-between gap-2.5 px-3 py-2.5 sm:px-3.5">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? 'Pause music' : 'Play music'}
            className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white transition-all cursor-pointer ${
              playing
                ? 'bg-gradient-to-br from-indigo-500 via-indigo-600 to-teal-500 shadow-[0_0_20px_rgba(99,102,241,0.45)] hover:brightness-110'
                : 'border border-white/10 bg-white/[0.08] hover:border-indigo-400/40 hover:bg-indigo-600'
            }`}
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
          </button>

          <div
            onClick={() => setExpanded((prev) => !prev)}
            className={`${expanded ? 'block' : 'hidden sm:block'} min-w-0 flex-1 cursor-pointer select-none`}
          >
            <div className="flex items-center gap-1.5">
              <Sparkles className={`h-3 w-3 shrink-0 transition-colors ${playing ? 'text-teal-300' : 'text-slate-500'}`} />
              <p className="truncate text-xs font-semibold tracking-tight text-slate-100">
                {currentTrack.name}
              </p>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 pl-4.5 text-[11px] font-mono">
              <span className={playing ? 'text-teal-300' : 'text-slate-400'}>
                {playing ? 'Playing' : 'Paused'}
              </span>
              <span className="text-slate-600">·</span>
              <span className="text-indigo-300 tabular-nums">{volumePercent}% Vol</span>
            </div>
          </div>

          <div className="flex h-6 items-end gap-[3px] px-1" aria-hidden="true">
            {bars.map((heightPct, idx) => (
              <span
                key={idx}
                className={`w-[3px] rounded-full transition-all duration-300 ${
                  playing
                    ? 'bg-gradient-to-t from-indigo-500 via-cyan-400 to-teal-300 shadow-[0_0_8px_rgba(45,212,191,0.45)]'
                    : 'bg-slate-600/50'
                }`}
                style={{ height: playing ? `${heightPct}%` : '22%' }}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => updateVolume(volume > 0 ? 0 : 1)}
            aria-label={volume === 0 ? 'Unmute audio to 100%' : 'Mute audio'}
            title={volume === 0 ? 'Unmute (100%)' : `Volume ${volumePercent}% (Click to mute)`}
            className="hidden sm:flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            {volume === 0 ? (
              <VolumeX className="h-3.5 w-3.5 text-rose-400" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-teal-300" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-label={expanded ? 'Collapse audio controls' : 'Expand audio controls'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>

        {expanded && (
          <div className="space-y-3.5 border-t border-white/10 bg-gradient-to-b from-white/[0.02] to-black/40 px-3.5 py-3.5 text-xs">
            <div className="relative overflow-hidden rounded-xl border border-indigo-400/20 bg-gradient-to-br from-indigo-500/15 via-slate-900/80 to-teal-500/10 p-3">
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-black/40 text-teal-300 ${
                      playing ? 'shadow-[0_0_16px_rgba(45,212,191,0.3)]' : ''
                    }`}
                  >
                    <Disc3 className={`h-4 w-4 ${playing ? 'animate-[spin_6s_linear_infinite]' : ''}`} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-xs font-semibold text-white">{currentTrack.name}</p>
                      <span className="shrink-0 rounded-md border border-teal-400/30 bg-teal-400/15 px-1.5 py-0.5 text-[10px] font-mono font-medium text-teal-200">
                        {currentTrack.badge}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-300/85">
                      {currentTrack.description}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => stepTrack(-1)}
                    aria-label="Previous track"
                    className="rounded-lg border border-white/10 bg-black/30 p-1.5 text-slate-200 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
                  >
                    <SkipBack className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepTrack(1)}
                    aria-label="Next track"
                    className="rounded-lg border border-white/10 bg-black/30 p-1.5 text-slate-200 hover:bg-white/15 hover:text-white transition-colors cursor-pointer"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => updateVolume(volume > 0 ? 0 : 1)}
                  aria-label={volume === 0 ? 'Unmute to 100%' : 'Mute audio'}
                  className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                >
                  {volume === 0 ? (
                    <VolumeX className="h-4 w-4 text-rose-400" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-teal-300" />
                  )}
                </button>
                <div className="relative flex flex-1 items-center">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-teal-300 transition-[width] duration-75"
                      style={{ width: `${volumePercent}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.02"
                    value={volume}
                    onChange={(e) => updateVolume(parseFloat(e.target.value))}
                    aria-label="Audio volume"
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => updateVolume(1)}
                  title="Set volume to 100%"
                  className="shrink-0 rounded-md border border-indigo-400/25 bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-200 tabular-nums hover:bg-indigo-500/25 transition-colors cursor-pointer"
                >
                  {volumePercent}%
                </button>
              </div>
            </div>

            <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
              {allTracks.map((track) => {
                const isSelected = track.id === currentTrack.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => selectTrack(track.id)}
                    className={`group flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-indigo-400/45 bg-gradient-to-r from-indigo-500/22 via-indigo-500/10 to-teal-500/12 text-white shadow-sm'
                        : 'border-white/[0.04] bg-white/[0.02] text-slate-400 hover:border-white/12 hover:bg-white/[0.06] hover:text-slate-100'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                          isSelected
                            ? 'border-teal-400/35 bg-indigo-500/25 text-teal-300'
                            : 'border-white/5 bg-white/[0.03] text-slate-500 group-hover:text-slate-300'
                        }`}
                      >
                        <Music2 className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-semibold">{track.name}</p>
                          <span
                            className={`rounded px-1.5 py-[1px] font-mono text-[9px] uppercase tracking-wider ${
                              isSelected
                                ? 'bg-teal-400/15 text-teal-300'
                                : 'bg-white/5 text-slate-500'
                            }`}
                          >
                            {track.badge}
                          </span>
                        </div>
                        <p className="truncate text-[10px] text-slate-400">{track.description}</p>
                      </div>
                    </div>
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className={`h-2 w-2 shrink-0 rounded-full bg-teal-400 shadow-[0_0_10px_rgba(45,212,191,0.95)] ${
                          playing ? 'animate-pulse' : ''
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
