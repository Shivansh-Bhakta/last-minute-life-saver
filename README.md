# The Last-Minute Life Saver - AI Productivity Companion

An AI productivity companion that forces a daily commitment ritual (morning intentions → evening confessions) instead of passive reminders, and uses a serverless agent to decompose, schedule, and re-prioritize tasks around that ritual on an interactive day-timeline calendar.

---

## Key Features

1. **Morning Check-In (Hard Gate)**: An in-app blocker modal on startup that displays previous carried-over tasks and requires typing or speaking intentions.
2. **AI Intent Extraction & Decomposition**: Calls Gemini 2.5 Flash to parse intentions into structured tasks. Vague tasks (e.g., *"work on project"*) are decomposed into concrete subtask checklists.
3. **Priority Packing Scheduler**: Sorts intentions based on urgency, carry-over penalties, and category scores, packing them sequentially into free daytime slots.
4. **Daytime Nudges**: Fires HTML5 Web Notifications and glassmorphic slide-in toast alerts when scheduled blocks start.
5. **Evening Confession (Hard Gate)**: Confirms task completions. Spoken confessions (e.g., *"I finished the code but missed the gym"*) are dynamically resolved via Gemini to check off items.
6. **Snooze daily reset**: Grants one free snooze daily. Subsequent snoozes apply a carry-over penalty increment to all today's pending tasks.
7. **Developer Time Travel**: A floating control widget that adjusts a database offset `time_offset_ms` to fast-forward/rewind the virtual clock to test morning/evening gates instantly.

---

## Tech Stack
* **Frontend**: Next.js 16+ (App Router) + React 19 + Tailwind CSS v4 + TypeScript
* **Database**: Native Node.js built-in `node:sqlite` (`DatabaseSync`)
* **AI Orchestration**: Gemini API (REST fetches) with a deterministic offline mock fallback
* **Speech Integration**: HTML5 Web Speech API (`SpeechRecognition` & `SpeechSynthesis`)

---

## Developer Setup Instructions

### 1. Installation
Clone the repository and install the dependencies:
```bash
npm install
```

### 2. Local SQLite DB Verification
Verify your environment support for Node's built-in SQLite engine and cascade constraints:
```bash
node scratch/test-db-raw.js
```

### 3. Configure Gemini API Key
To enable the AI agent, obtain an API key from [Google AI Studio](https://aistudio.google.com/) and:
* **Option A**: Paste it directly in the **Habits & Settings** tab in the dashboard.
* **Option B**: Create a `.env.local` file in the root directory:
  ```env
  GEMINI_API_KEY=your_gemini_api_key_here
  ```

### 4. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in Google Chrome.

---

## Deploying to Google Cloud (Cloud Run)

As required for evaluation, you can deploy this full-stack application directly to **Google Cloud Run** in a single terminal command using the Google Cloud CLI (no Dockerfile required).

1. Install the [GCP CLI](https://cloud.google.com/sdk/docs/install) and log in:
   ```bash
   gcloud auth login
   ```
2. Set your active Google Cloud Project (ensure billing is active):
   ```bash
   gcloud config set project YOUR_PROJECT_ID
   ```
3. Run the deployment build command:
   ```bash
   gcloud run deploy tasks-app --source . --allow-unauthenticated --set-env-vars="GEMINI_API_KEY=your_gemini_api_key"
   ```
4. Once successfully deployed, Cloud Run will output your live URL:
   `Service URL: https://tasks-app-xxxxxx-uc.a.run.app`

---

## Disclosures & Limitations

> [!WARNING]
> **Production API Key Storage**:
> For developer simplicity, users' Gemini API keys are saved in plaintext columns inside `data.db`. In production environments, database secrets must be encrypted.

> [!NOTE]
> **Web Speech Browser Support**:
> The HTML5 Web Speech API `SpeechRecognition` is optimized for **Google Chrome** and other Chromium-based browsers. We recommend using Chrome for evaluation.
