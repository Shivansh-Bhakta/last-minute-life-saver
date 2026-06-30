import { Task, Subtask, CategoryScore } from './db';

// Helper to make REST API requests to Gemini 2.5 Flash
async function callGemini(prompt: string, apiKey: string, responseMimeType?: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
  
  const body: any = {
    contents: [
      {
        parts: [
          {
            text: prompt
          }
        ]
      }
    ]
  };

  if (responseMimeType) {
    body.generationConfig = {
      responseMimeType: responseMimeType
    };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText}`);
  }

  const json = await res.json();
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini API returned an empty response');
  }

  return text;
}

// Extracted Task interface
export interface ExtractedTask {
  title: string;
  category: 'work' | 'study' | 'health' | 'finance' | 'chores' | 'admin' | 'other';
  estimated_minutes: number;
  deadline?: string; // HH:MM or ISO string
  is_vague: boolean;
}

// Decomposed Subtask interface
export interface DecomposedSubtask {
  title: string;
  estimated_minutes: number;
}

// 1. Morning Intent Parser
export async function parseIntent(rawInput: string, apiKey?: string): Promise<ExtractedTask[]> {
  if (!apiKey) {
    return parseIntentMock(rawInput);
  }

  const prompt = `
You are the morning task parser for a high-intensity commitment app called "The Last-Minute Life Saver".
Extract a list of discrete tasks from the user's stated intentions for today.

User Intentions: "${rawInput}"

For each extracted task, return a JSON object with:
- "title": A concise description of the task.
- "category": Must be one of the following lowercase strings: "work", "study", "health", "finance", "chores", "admin", "other".
- "estimated_minutes": Estimated duration to complete the task (default to 30 if unclear).
- "deadline": A deadline time if mentioned (format as HH:MM or ISO timestamp, otherwise null).
- "is_vague": Boolean indicating if the task is vague (e.g. "work on project", "study", "do chores") and needs to be broken down into specific steps.

Your response must be a strict JSON array of objects. Do not include markdown code block formatting like \`\`\`json. Output raw JSON only.
`;

  try {
    const rawResult = await callGemini(prompt, apiKey, 'application/json');
    // Strip markdown formatting if any was returned despite instructions
    const cleanJson = rawResult.replace(/```json/g, '').replace(/```/g, '').trim();
    return JSON.parse(cleanJson) as ExtractedTask[];
  } catch (error) {
    console.error('Failed to parse intent with Gemini. Falling back to mock.', error);
    return parseIntentMock(rawInput);
  }
}

// 2. Task Decomposer
export async function decomposeTask(title: string, apiKey?: string): Promise<DecomposedSubtask[]> {
  if (!apiKey) {
    return decomposeTaskMock(title);
  }

  const prompt = `
You are an agent decomposition node. The user has proposed a vague task: "${title}".
Break this task down into 2 to 4 concrete, actionable, sequential subtasks with realistic estimated minutes.

For example, "work on homework" can be decomposed into:
1. "Review assignment requirements" (15m)
2. "Draft code and core logic" (60m)
3. "Test edge cases and submit" (30m)

Return a strict JSON array of objects, each containing:
- "title": Concise subtask description.
- "estimated_minutes": Estimated duration in minutes.

Output raw JSON only. Do not include markdown blocks.
`;

  try {
    const rawResult = await callGemini(prompt, apiKey, 'application/json');
    const cleanJson = rawResult.replace(/```json/g, '').replace(/```/g, '').trim();
    return JSON.parse(cleanJson) as DecomposedSubtask[];
  } catch (error) {
    console.error('Failed to decompose task with Gemini. Falling back to mock.', error);
    return decomposeTaskMock(title);
  }
}

// 3. Evening Reconciliation Summary
export async function reconcileEvening(
  tasks: { title: string; category: string; status: string; carry_over_count: number }[],
  apiKey?: string
): Promise<string> {
  if (!apiKey) {
    return reconcileEveningMock(tasks);
  }

  const prompt = `
The user is doing their evening check-in / confession for today's tasks.
Here is today's task status list:
${JSON.stringify(tasks, null, 2)}

Write a brief 2-3 sentence encouraging but slightly snarky/sarcastic AI summary.
Acknowledge their successes, mention any tasks they failed to finish (especially highlight if a task was carried over multiple times), and push them to commit harder tomorrow.
Keep it personal and human. Output plain text only.
`;

  try {
    return await callGemini(prompt, apiKey);
  } catch (error) {
    console.error('Failed to reconcile evening with Gemini. Falling back to mock.', error);
    return reconcileEveningMock(tasks);
  }
}

// 4. Weekly Personalized Summary Recommendations
export async function getRecommendations(
  completedTasks: Task[],
  categoryScores: CategoryScore[],
  apiKey?: string
): Promise<string> {
  if (!apiKey) {
    return getRecommendationsMock(completedTasks, categoryScores);
  }

  const prompt = `
You are the AI productivity analyst for "The Last-Minute Life Saver".
Analyze the user's task history and category scores:
Completed/Failed Tasks: ${JSON.stringify(completedTasks.map(t => ({ title: t.title, category: t.category, status: t.status, carry_over: t.carry_over_count })), null, 2)}
Category Scores: ${JSON.stringify(categoryScores, null, 2)}

Generate a personalized weekly summary. Formulate it as markdown text containing:
1. **Completion Statistics**: Clear review of their active categories and completion rates.
2. **Behavioral Patterns**: Analyze what categories or tasks they delay, snooze, or fail at vs. finish quickly (e.g. "You delay chores until night, but code early").
3. **Actionable Scheduling Hack**: A concrete scheduling recommendation (e.g., "Schedule admin tasks first thing at 9:00 AM tomorrow before you lose steam").

Keep the tone direct, helpful, and highly insightful.
`;

  try {
    return await callGemini(prompt, apiKey);
  } catch (error) {
    console.error('Failed to get recommendations with Gemini. Falling back to mock.', error);
    return getRecommendationsMock(completedTasks, categoryScores);
  }
}

/* --- MOCK FALLBACKS (Zero API Key Mode) --- */

function parseIntentMock(rawInput: string): ExtractedTask[] {
  const input = rawInput.toLowerCase();
  const tasks: ExtractedTask[] = [];

  // Very simple parsing heuristics for mock mode
  const sentences = input.split(/[.,;]|\band\b/).map(s => s.trim()).filter(Boolean);
  
  for (const sentence of sentences) {
    let category: ExtractedTask['category'] = 'other';
    let minutes = 30;
    let isVague = false;
    let deadline: string | undefined = undefined;

    if (sentence.includes('gym') || sentence.includes('workout') || sentence.includes('run') || sentence.includes('exercise')) {
      category = 'health';
      minutes = 60;
    } else if (sentence.includes('code') || sentence.includes('program') || sentence.includes('project') || sentence.includes('dev')) {
      category = 'work';
      minutes = 120;
      isVague = sentence.length < 20; // Short codes tasks are vague
    } else if (sentence.includes('study') || sentence.includes('read') || sentence.includes('homework') || sentence.includes('class') || sentence.includes('assignment')) {
      category = 'study';
      minutes = 90;
      isVague = sentence.length < 25;
    } else if (sentence.includes('clean') || sentence.includes('wash') || sentence.includes('laundry') || sentence.includes('dishes') || sentence.includes('chore')) {
      category = 'chores';
      minutes = 45;
    } else if (sentence.includes('email') || sentence.includes('call') || sentence.includes('schedule') || sentence.includes('meet')) {
      category = 'admin';
      minutes = 20;
    } else if (sentence.includes('pay') || sentence.includes('bill') || sentence.includes('buy') || sentence.includes('rent')) {
      category = 'finance';
      minutes = 15;
    }

    // Try parsing simple deadlines: "by 3pm", "at 5"
    const byMatch = sentence.match(/(?:by|at)\s*(\d{1,2})(?:\s*([ap]m))?/i);
    if (byMatch) {
      let hr = parseInt(byMatch[1]);
      const ampm = byMatch[2] ? byMatch[2].toLowerCase() : '';
      if (ampm === 'pm' && hr < 12) hr += 12;
      if (ampm === 'am' && hr === 12) hr = 0;
      
      // Zero-pad
      const hrStr = hr.toString().padStart(2, '0');
      deadline = `${hrStr}:00`;
    }

    // Check vagueness
    if (sentence.split(' ').length <= 3) {
      isVague = true;
    }

    // Capitalize first letter of sentence for title
    const title = sentence.charAt(0).toUpperCase() + sentence.slice(1);
    tasks.push({
      title,
      category,
      estimated_minutes: minutes,
      deadline,
      is_vague: isVague
    });
  }

  // If no tasks found, return a default one
  if (tasks.length === 0) {
    tasks.push({
      title: rawInput,
      category: 'other',
      estimated_minutes: 45,
      is_vague: true
    });
  }

  return tasks;
}

function decomposeTaskMock(title: string): DecomposedSubtask[] {
  const t = title.toLowerCase();
  
  if (t.includes('assignment') || t.includes('homework') || t.includes('study')) {
    return [
      { title: 'Read instructions & set up workspace', estimated_minutes: 15 },
      { title: 'Complete core research & drafting', estimated_minutes: 45 },
      { title: 'Verify answers & format submission', estimated_minutes: 30 }
    ];
  }
  
  if (t.includes('project') || t.includes('code') || t.includes('develop')) {
    return [
      { title: 'Plan architecture & design schema', estimated_minutes: 30 },
      { title: 'Implement primary core module', estimated_minutes: 60 },
      { title: 'Test endpoints & debug features', estimated_minutes: 30 }
    ];
  }

  if (t.includes('clean') || t.includes('house') || t.includes('chore') || t.includes('room')) {
    return [
      { title: 'Clear clutter & organize surfaces', estimated_minutes: 15 },
      { title: 'Sweep, vacuum, & mop floors', estimated_minutes: 20 },
      { title: 'Take out garbage & recycle', estimated_minutes: 10 }
    ];
  }

  // Generic fallback decomposition
  return [
    { title: 'Formulate initial outline & gather assets', estimated_minutes: 15 },
    { title: 'Execute deep work focused session', estimated_minutes: Math.max(15, Math.floor(t.length * 2)) },
    { title: 'Review completed work & sign off', estimated_minutes: 15 }
  ];
}

function reconcileEveningMock(tasks: { title: string; category: string; status: string; carry_over_count: number }[]): string {
  const completed = tasks.filter(t => t.status === 'done');
  const carried = tasks.filter(t => t.status === 'carried_over' || t.status === 'pending');
  const percent = tasks.length > 0 ? Math.round((completed.length / tasks.length) * 100) : 0;

  if (percent === 100) {
    return `Incredible work today! You nailed all ${completed.length} tasks and took zero carry-over hits. Keep this streak alive tomorrow, or I will find something harder to schedule.`;
  }
  
  if (percent >= 50) {
    return `Not bad. You finished ${completed.length} tasks, but let ${carried.length} slip. The unfinished items are rolling over with carry-over penalties. Sleep on it and do better tomorrow.`;
  }

  const multiCarried = carried.filter(c => c.carry_over_count >= 1);
  const penaltyMsg = multiCarried.length > 0 
    ? ` Specifically, "${multiCarried[0].title}" is turning into a habit. Prepare for severe priority penalties tomorrow.` 
    : '';

  return `Only ${percent}% completion? You finished ${completed.length} tasks and neglected ${carried.length}.${penaltyMsg} Get some rest; tomorrow we schedule your hardest categories first.`;
}

function getRecommendationsMock(completedTasks: Task[], categoryScores: CategoryScore[]): string {
  const worstScore = [...categoryScores].sort((a, b) => a.completion_rate - b.completion_rate)[0];
  const worstCat = worstScore ? worstScore.category : 'work';
  const worstRate = worstScore ? Math.round(worstScore.completion_rate * 100) : 50;

  return `
### Weekly Productivity Summary (Mock Mode)

#### 📊 Completion Statistics
You completed ${completedTasks.filter(t => t.status === 'done').length} total tasks this week.
Your active categories completion rates:
${categoryScores.map(s => `- **${s.category}**: ${Math.round(s.completion_rate * 100)}% on-time`).join('\n') || '- No historical stats loaded yet.'}

#### 🔍 Behavioral Patterns
- You show a clear delay tendency in the **${worstCat}** category (only **${worstRate}%** finished on-time).
- Carried-over items accumulate heavily on workdays, which shifts evening rituals past schedule.

#### 💡 Actionable Recommendation
- **The Early ${worstCat.toUpperCase()} Strategy**: Tomorrow morning, I will schedule your **${worstCat}** intentions in your first available morning block. Finishing this category early will prevent carry-over cascades!
`;
}
