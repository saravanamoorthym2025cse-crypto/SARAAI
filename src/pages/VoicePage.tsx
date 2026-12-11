import { useEffect, useState } from 'react';
import { Mic, MicOff, Square, Volume2, VolumeX } from 'lucide-react';
import { AssistantOrb } from '../components/AssistantOrb.tsx';
import type { useVoiceAssistant } from '../hooks/useVoiceAssistant.ts';
import { api } from '../services/api.ts';
import type {
  AIProviderPreference,
  UserPreferences,
  UserProfile,
  VoicePreset,
} from '../types/index.ts';

interface VoicePageProps {
  user: UserProfile;
  voice: ReturnType<typeof useVoiceAssistant>;
  onUpdatePreferences: (prefs: Partial<UserPreferences>) => Promise<UserProfile>;
}

export function VoicePage({ user, voice, onUpdatePreferences }: VoicePageProps) {
  const [voices, setVoices] = useState<VoicePreset[]>([]);
  const assistantName = user.preferences.assistantName || 'SARA';

  useEffect(() => {
    void api.ai
      .listVoices()
      .then((res) => setVoices(Array.isArray(res?.voices) ? res.voices : []))
      .catch(() => {});
  }, []);

  return (
    <div className="mx-auto max-w-[1280px] p-4 sm:p-6 space-y-6">
      <div className="grid gap-6 lg:grid-cols-12 items-stretch">
        {/* Main Interactive Voice Stage */}
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-6 backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                {assistantName} Voice Studio
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {voice.mode === 'live'
                  ? 'Real-Time Gemini Live audio streaming with interruption support'
                  : 'Standard Speech-to-Text + AI Reasoning + Neural / Browser Speech'}
              </p>
            </div>

            {/* Mode Switcher */}
            <div className="flex items-center rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#070B14] p-1">
              <button
                type="button"
                onClick={() => {
                  if (voice.liveConnected) voice.stopListeningOrSpeaking();
                  voice.setMode('standard');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  voice.mode === 'standard'
                    ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Standard Voice
              </button>
              <button
                type="button"
                onClick={() => {
                  voice.stopListeningOrSpeaking();
                  voice.setMode('live');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  voice.mode === 'live'
                    ? 'bg-white dark:bg-violet-600 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Real-Time Live
              </button>
            </div>
          </div>

          <div className="my-8 flex flex-col items-center justify-center">
            <AssistantOrb
              state={voice.voiceState}
              amplitudeRef={voice.amplitudeRef}
              size="lg"
              accentColor={voice.mode === 'live' ? 'purple' : user.preferences.accentColor}
              assistantName={assistantName}
              onToggle={voice.toggleVoice}
            />

            {voice.interimTranscript && (
              <p className="mt-4 max-w-md text-center text-sm text-blue-600 dark:text-blue-300">
                “{voice.interimTranscript}”
              </p>
            )}
          </div>

          {/* Voice Transport Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-200 dark:border-white/8 pt-5">
            <button
              type="button"
              onClick={voice.toggleVoice}
              className={`flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 ${
                voice.voiceState === 'idle' && !voice.liveConnected
                  ? 'bg-blue-600 hover:bg-blue-500'
                  : 'bg-rose-600 hover:bg-rose-500'
              }`}
            >
              {voice.voiceState === 'idle' && !voice.liveConnected ? (
                <>
                  <Mic className="h-4 w-4" />
                  <span>{voice.mode === 'live' ? 'Start Live Session' : 'Start Speaking'}</span>
                </>
              ) : (
                <>
                  <Square className="h-4 w-4 fill-current" />
                  <span>{voice.mode === 'live' ? 'End Live Session' : 'Stop / Interrupt'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => voice.setMuted(!voice.muted)}
              className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
            >
              {voice.muted ? (
                <>
                  <VolumeX className="h-4 w-4 text-rose-500" />
                  <span>Unmute Audio</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4 text-blue-500" />
                  <span>Mute Audio</span>
                </>
              )}
            </button>

            {voice.voiceState === 'speaking' && (
              <button
                type="button"
                onClick={voice.stopPlayback}
                className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-sm font-medium text-amber-500 hover:bg-amber-500/20 transition-colors whitespace-nowrap shrink-0"
              >
                <MicOff className="h-4 w-4" />
                <span>Interrupt Speech</span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Audio Parameters & Voice History */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-5 space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Voice Calibration
            </h3>

            <div className="space-y-1.5">
              <label htmlFor="voice-ai-provider" className="block text-xs text-slate-500 dark:text-slate-400">
                AI Reasoning Provider
              </label>
              <select
                id="voice-ai-provider"
                value={user.preferences.aiProvider || 'auto'}
                onChange={(e) =>
                  void onUpdatePreferences({ aiProvider: e.target.value as AIProviderPreference })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
              >
                <option value="auto">Auto (Smart Fallback)</option>
                <option value="groq">Groq (Standard Voice)</option>
                <option value="gemini">Gemini (Standard & Live)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="voice-preset" className="block text-xs text-slate-500 dark:text-slate-400">
                Assistant Voice
              </label>
              <select
                id="voice-preset"
                value={user.preferences.voiceName}
                onChange={(e) => void onUpdatePreferences({ voiceName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
              >
                {(voices.length > 0
                  ? voices
                  : [
                      { id: 'Zephyr', display_name: 'Zephyr', gender: 'female', description: '' },
                      { id: 'Kore', display_name: 'Kore', gender: 'female', description: '' },
                      { id: 'Puck', display_name: 'Puck', gender: 'male', description: '' },
                      { id: 'Charon', display_name: 'Charon', gender: 'male', description: '' },
                    ]
                ).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.display_name} ({v.gender})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <label htmlFor="speech-speed">Speech Speed</label>
                <span className="font-mono tabular-nums">{user.preferences.speechSpeed.toFixed(2)}x</span>
              </div>
              <input
                id="speech-speed"
                type="range"
                min={0.75}
                max={1.5}
                step={0.05}
                value={user.preferences.speechSpeed}
                onChange={(e) =>
                  void onUpdatePreferences({ speechSpeed: Number(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
            </div>
          </div>

          <div className="flex-1 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-5 flex flex-col">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white pb-3 border-b border-slate-200 dark:border-white/8">
              Voice Conversation History
            </h3>
            <div className="mt-3 flex-1 max-h-80 overflow-y-auto space-y-3">
              {voice.history.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Press Start Speaking to begin a voice exchange with {assistantName}.
                </p>
              ) : (
                voice.history.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-slate-100 dark:border-white/8 bg-slate-50 dark:bg-[#070B14] p-3"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pb-1">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {entry.role === 'user' ? 'You' : assistantName} ·{' '}
                        {entry.mode === 'live' ? 'Live' : 'Standard'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {new Date(entry.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                      {entry.text}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
