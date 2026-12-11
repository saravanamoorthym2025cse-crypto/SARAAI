# SARA AI — Personal AI Assistant Operating System

SARA AI is a full-stack personal AI operating system built with React, TypeScript, Tailwind CSS, Express, MongoDB/Mongoose, and a multi-provider AI engine supporting Groq (`llama-3.3-70b-versatile`, `qwen/qwen3.8-27b`, `llama-3.1-8b-instant`, `whisper-large-v3-turbo`) and Google Gemini (`@google/genai`).

## Features

- **Central Command Dashboard**: Live date/time, interactive audio-reactive AI orb & waveform, quick AI command bar, today's tasks, upcoming reminders, productivity metrics, and recent sessions.
- **Multi-Provider AI Engine (Auto / Groq / Gemini)**: Centralized AI orchestration prioritizing Groq (`llama-3.3-70b-versatile` with automatic model fallback) alongside optional Google Gemini (`gemini-2.5-flash`, `gemini-4-hydrogen`, `gemini-3.5-flash-lite`) with streaming SSE responses, conversation memory, and tool calling.
- **Multi-Session AI Chat**: Streaming SSE responses, Markdown + code block rendering, searchable conversation history, live AI engine switching, and server-side tool execution with explicit user confirmation guards for destructive actions.
- **Dual-Mode Voice Studio**:
  - **Mode A (Standard Voice)**: Browser Speech Recognition or server-side Groq Whisper / Gemini transcription + Gemini TTS or browser `SpeechSynthesis` fallback.
  - **Mode B (Real-Time Live Voice)**: Full-duplex WebSocket bridge (`/ws/live`) to Gemini Live API (`gemini-4-live`) with 16kHz input / 24kHz audio output, interruption support, and live transcripts.
- **Task Management**: Natural-language task creation, categories (`Personal`, `College`, `Work`, `Projects`, `Learning`, `Others`), priority levels (`Low`, `Medium`, `High`, `Urgent`), filters (`Today`, `Upcoming`, `Overdue`, `Completed`), and sorting.
- **Smart Reminders**: Persistent backend scheduler with `daily`, `weekly`, and `custom` recurrence, timezone handling, snooze controls, in-app toasts, browser push alerts, and optional SMTP email delivery.
- **Personal Memory Vault**: Categorized user preferences, notes, goals, and project context with master enable/disable control and explicit consent prompts before storing sensitive data.
- **Security & Auth**: JWT authentication, `bcryptjs` password hashing, Zod request validation, Helmet security headers, rate limiting, CORS origin filtering, and strict per-user data ownership.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (see `.env.example`):
   - `GROQ_API_KEY`: Your Groq API key (server-side only, primary in Auto mode).
   - `GROQ_MODEL`: Optional default Groq model (`llama-3.3-70b-versatile` by default).
   - `GEMINI_API_KEY`: Optional Google Gemini API key (server-side only).
   - `GEMINI_MODEL`: Optional default Gemini model (`gemini-2.5-flash` by default).
   - `MONGODB_URI`: Your MongoDB Atlas or local MongoDB connection string. *(If left unset in development, SARA AI automatically uses a persistent local store at `.data/sara-store.json`.)*
   - `JWT_SECRET`: Secret key for signing JWT tokens (recommended for production).
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`: Optional SMTP settings for reminder emails.
3. Start development server:
   ```bash
   npm run dev
   ```
4. Run automated integration tests:
   ```bash
   npm test
   ```

## Production Deployment

- **Database**: Create a MongoDB Atlas cluster and copy the connection string into `MONGODB_URI`.
- **Backend (Render)**: Deploy using `render.yaml` (`npm install && npm run build` and `npm start`).
- **Frontend (Vercel)**: Update the `/api/(.*)` destination in `vercel.json` to your Render service URL and deploy with `npm run build` (`dist/`).
