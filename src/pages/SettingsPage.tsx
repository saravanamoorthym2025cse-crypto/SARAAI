import { useEffect, useState, type FormEvent } from 'react';
import { LogOut, Save } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.tsx';
import { api } from '../services/api.ts';
import type {
  AIProviderPreference,
  AIProviderStatus,
  EmailNotificationStatus,
  UserPreferences,
  UserProfile,
  VoicePreset,
} from '../types/index.ts';

interface SettingsPageProps {
  user: UserProfile;
  onUpdatePreferences: (prefs: Partial<UserPreferences>, name?: string) => Promise<UserProfile>;
  onLogout: () => Promise<void>;
}

export function SettingsPage({ user, onUpdatePreferences, onLogout }: SettingsPageProps) {
  const { pushToast } = useToast();

  const [name, setName] = useState(user.name);
  const [assistantName, setAssistantName] = useState(user.preferences.assistantName);
  const [aiProvider, setAiProvider] = useState<AIProviderPreference>(
    user.preferences.aiProvider || 'auto'
  );
  const [groqModel, setGroqModel] = useState(
    user.preferences.groqModel && !/gpt-oss/i.test(user.preferences.groqModel)
      ? user.preferences.groqModel
      : 'llama-3.3-70b-versatile'
  );
  const [geminiModel, setGeminiModel] = useState(
    user.preferences.geminiModel || 'gemini-2.5-flash'
  );
  const [voiceName, setVoiceName] = useState(user.preferences.voiceName);
  const [speechSpeed, setSpeechSpeed] = useState(user.preferences.speechSpeed);
  const [responseStyle, setResponseStyle] = useState(user.preferences.responseStyle);
  const [customSystemPrompt, setCustomSystemPrompt] = useState(
    user.preferences.customSystemPrompt
  );
  const [themeMode, setThemeMode] = useState(user.preferences.themeMode);
  const [accentColor, setAccentColor] = useState(user.preferences.accentColor);
  const [timezone, setTimezone] = useState(user.preferences.timezone);
  const [memoryEnabled, setMemoryEnabled] = useState(user.preferences.memoryEnabled);
  const [inAppNotif, setInAppNotif] = useState(user.preferences?.notifications?.inApp ?? true);
  const [browserNotif, setBrowserNotif] = useState(user.preferences?.notifications?.browser ?? true);
  const [emailNotif, setEmailNotif] = useState(user.preferences?.notifications?.email ?? false);
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const [voices, setVoices] = useState<VoicePreset[]>([]);
  const [providerStatus, setProviderStatus] = useState<AIProviderStatus | null>(null);
  const [emailStatus, setEmailStatus] = useState<EmailNotificationStatus | null>(null);

  useEffect(() => {
    void api.ai
      .listVoices()
      .then((r) => setVoices(Array.isArray(r?.voices) ? r.voices : []))
      .catch(() => {});
    void api.ai.getProviders().then(setProviderStatus).catch(() => {});
    void api.profile
      .get()
      .then((r) => {
        if (r?.emailNotifications) {
          setEmailStatus(r.emailNotifications);
          if (!r.emailNotifications.configured) {
            setEmailNotif(false);
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdatePreferences(
        {
          assistantName: assistantName.trim() || 'SARA',
          aiProvider,
          groqModel,
          geminiModel,
          voiceName,
          speechSpeed,
          responseStyle,
          customSystemPrompt,
          themeMode,
          accentColor,
          timezone,
          memoryEnabled,
          notifications: {
            inApp: inAppNotif,
            browser: browserNotif,
            email: emailStatus?.configured ? emailNotif : false,
          },
        },
        name.trim()
      );
      pushToast({ title: 'Settings saved', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Failed to save settings',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setChangingPassword(true);
    try {
      await api.profile.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      pushToast({ title: 'Password updated', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Password update failed',
        message: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1000px] space-y-6 p-4 sm:p-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
            System Settings
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Configure your profile, AI provider, voice calibration, and privacy controls.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onLogout()}
          className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-500 hover:bg-rose-500/20 whitespace-nowrap shrink-0"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>

      <form onSubmit={handleSaveProfile} className="space-y-6">
        {/* Profile & Assistant Identity */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Profile & Assistant Identity
          </h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Your Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Assistant Name
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={assistantName}
                onChange={(e) => setAssistantName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Timezone
              </label>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="America/Los_Angeles"
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                AI Response Style
              </label>
              <select
                value={responseStyle}
                onChange={(e) =>
                  setResponseStyle(e.target.value as UserPreferences['responseStyle'])
                }
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="concise">Concise</option>
                <option value="balanced">Balanced</option>
                <option value="detailed">Detailed</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Custom System Instructions
            </label>
            <textarea
              rows={3}
              value={customSystemPrompt}
              onChange={(e) => setCustomSystemPrompt(e.target.value)}
              placeholder="Optional instructions shaping how your assistant communicates..."
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </section>

        {/* AI Provider Configuration */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              AI Provider Configuration
            </h3>
            {providerStatus && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Groq: {providerStatus.groqConfigured ? 'Configured' : 'Missing key'} · Gemini:{' '}
                {providerStatus.geminiConfigured
                  ? providerStatus.geminiInCooldown
                    ? 'Restricted / Cooldown'
                    : 'Configured'
                  : 'Missing key'}
              </span>
            )}
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="settings-ai-provider"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                AI Engine
              </label>
              <select
                id="settings-ai-provider"
                value={aiProvider}
                onChange={(e) => setAiProvider(e.target.value as AIProviderPreference)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="auto">Auto (Smart Fallback)</option>
                <option value="groq">Groq</option>
                <option value="gemini">Google Gemini</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="settings-groq-model"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Groq Model
              </label>
              <select
                id="settings-groq-model"
                value={groqModel}
                onChange={(e) => setGroqModel(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                {(providerStatus?.supportedGroqModels && providerStatus.supportedGroqModels.length > 0
                  ? providerStatus.supportedGroqModels
                  : ['llama-3.3-70b-versatile', 'qwen/qwen3.8-27b', 'llama-3.1-8b-instant']
                ).map((modelId) => (
                  <option key={modelId} value={modelId}>
                    {modelId}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="settings-gemini-model"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Gemini Model
              </label>
              <select
                id="settings-gemini-model"
                value={geminiModel}
                onChange={(e) => setGeminiModel(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="gemini-2.5-flash">gemini-2.5-flash (Primary)</option>
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (Gemini 4 Flash)</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Lightweight)</option>
              </select>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            API keys (GROQ_API_KEY and GEMINI_API_KEY) are securely loaded from Settings &gt; Secrets on the backend. Auto mode prioritizes Groq and switches providers automatically if access is restricted.
          </p>
        </section>

        {/* Voice & Appearance */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Voice & Appearance
          </h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Voice Preset
              </label>
              <select
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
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
              <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                <span>Speech Speed</span>
                <span className="font-mono tabular-nums">{speechSpeed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.5}
                step={0.05}
                value={speechSpeed}
                onChange={(e) => setSpeechSpeed(Number(e.target.value))}
                className="w-full accent-blue-600 mt-2"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Theme Mode
              </label>
              <select
                value={themeMode}
                onChange={(e) => setThemeMode(e.target.value as 'dark' | 'light')}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="dark">Dark Mode (Primary)</option>
                <option value="light">Light Mode</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Orb Accent Color
              </label>
              <select
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value as 'blue' | 'purple')}
                className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="blue">Cobalt Blue</option>
                <option value="purple">Electric Violet</option>
              </select>
            </div>
          </div>
        </section>

        {/* Notifications & Memory Controls */}
        <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Notifications & Privacy
          </h3>
          <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
            <label className="flex items-center justify-between">
              <span>Enable Personal Memory Vault</span>
              <input
                type="checkbox"
                checked={memoryEnabled}
                onChange={(e) => setMemoryEnabled(e.target.checked)}
                className="h-4 w-4 accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between">
              <span>In-App Reminder Alerts</span>
              <input
                type="checkbox"
                checked={inAppNotif}
                onChange={(e) => setInAppNotif(e.target.checked)}
                className="h-4 w-4 accent-blue-600"
              />
            </label>
            <label className="flex items-center justify-between">
              <span>Browser Push Notifications</span>
              <input
                type="checkbox"
                checked={browserNotif}
                onChange={(e) => setBrowserNotif(e.target.checked)}
                className="h-4 w-4 accent-blue-600"
              />
            </label>
            <div className="space-y-1">
              <label
                className={`flex items-center justify-between ${
                  emailStatus && !emailStatus.configured ? 'opacity-60 cursor-not-allowed' : ''
                }`}
              >
                <span>Email Reminder Delivery</span>
                <input
                  type="checkbox"
                  disabled={Boolean(emailStatus && !emailStatus.configured)}
                  checked={emailStatus && !emailStatus.configured ? false : emailNotif}
                  onChange={(e) => setEmailNotif(e.target.checked)}
                  className="h-4 w-4 accent-blue-600 disabled:cursor-not-allowed"
                />
              </label>
              {emailStatus && !emailStatus.configured && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {emailStatus.message || 'Email notifications are not configured.'}
                </p>
              )}
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save Preferences'}</span>
            </button>
          </div>
        </section>
      </form>

      {/* Password Update */}
      <form
        onSubmit={handlePasswordChange}
        className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0D1424]/90 p-6 space-y-4"
      >
        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Security & Password
        </h3>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              New Password (min 8 chars)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#070B14] px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={changingPassword}
            className="rounded-xl border border-slate-200 dark:border-white/10 px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5"
          >
            {changingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </form>
    </div>
  );
}
