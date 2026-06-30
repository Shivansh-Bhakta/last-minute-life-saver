import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { 
  getUser, 
  getTasks, 
  updateTask, 
  updateSubtask,
  getSubtasks,
  createCheckIn, 
  updateCategoryScore,
  getCategoryScores
} from '@/lib/db';
import { reconcileEvening } from '@/lib/agent';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { raw_input, task_updates, transcribed_from_voice } = body;

    const user = getUser('default-user');
    const virtualNow = new Date(Date.now() + user.time_offset_ms);
    const createdIso = virtualNow.toISOString();
    const todayDateStr = createdIso.split('T')[0];

    // 1. Audit check-in
    const checkinId = randomUUID();
    createCheckIn({
      id: checkinId,
      user_id: 'default-user',
      type: 'evening',
      raw_input: raw_input || 'Manual Status Update',
      transcribed_from_voice: transcribed_from_voice ? 1 : 0,
      created_at: createdIso
    });

    // 2. Fetch today's scheduled tasks
    const dbTasks = getTasks('default-user');
    
    // Today's tasks are those scheduled for today, or dynamic pending tasks that were scheduled start today
    const todaysTasks = dbTasks.filter(t => {
      if (!t.scheduled_start) return false;
      const schedDate = t.scheduled_start.split('T')[0];
      return schedDate === todayDateStr && t.status !== 'done';
    });

    if (todaysTasks.length === 0) {
      return NextResponse.json({ 
        message: 'No active tasks scheduled for today to reconcile.',
        summary: 'No tasks scheduled for today. Create some intentions tomorrow!' 
      });
    }

    // 3. Resolve status updates
    let resolvedUpdates: Record<string, 'done' | 'carried_over'> = {};

    if (task_updates && Object.keys(task_updates).length > 0) {
      // Direct checkbox manual updates
      resolvedUpdates = task_updates;
    } else if (raw_input && user.gemini_api_key) {
      // Parse speech/typed confession with Gemini
      try {
        const prompt = `
Given this user's evening confession about their tasks today:
Confession: "${raw_input}"

And today's scheduled tasks:
${JSON.stringify(todaysTasks.map(t => ({ id: t.id, title: t.title })))}

Decide if each task was completed or not. Return a JSON object mapping each task's "id" to either "done" (completed) or "carried_over" (not completed or postponed).
If a task is not mentioned, or the user says they didn't finish it, map it to "carried_over".
Output a strict JSON object. Do not include markdown code block characters.
`;
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${user.gemini_api_key}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' }
          })
        });
        
        if (res.ok) {
          const jsonRes = await res.json();
          const txt = jsonRes.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
          const cleanTxt = txt.replace(/```json/g, '').replace(/```/g, '').trim();
          resolvedUpdates = JSON.parse(cleanTxt);
        }
      } catch (err) {
        console.error('Failed to parse evening confession with Gemini, falling back to all carried_over', err);
      }
    }

    // Fallback: any task not resolved becomes 'carried_over'
    for (const t of todaysTasks) {
      if (!resolvedUpdates[t.id]) {
        resolvedUpdates[t.id] = 'carried_over';
      }
    }

    // 4. Update tasks, subtasks, and category scores
    const updatedTasksList: any[] = [];
    for (const t of todaysTasks) {
      const finalStatus = resolvedUpdates[t.id];
      const isDone = finalStatus === 'done';
      
      const newCarryOverCount = isDone ? t.carry_over_count : t.carry_over_count + 1;

      // Update task in database
      updateTask(t.id, {
        status: finalStatus,
        carry_over_count: newCarryOverCount
      });

      // Cascade to subtasks
      const subtasks = getSubtasks(t.id);
      for (const sub of subtasks) {
        updateSubtask(sub.id, { status: isDone ? 'done' : 'pending' });
      }

      // Update category scores
      updateCategoryScore(
        'default-user',
        t.category,
        1, // increment total tasks by 1
        isDone ? 1 : 0, // increment completed tasks by 1 if done
        createdIso
      );

      updatedTasksList.push({
        ...t,
        status: finalStatus,
        carry_over_count: newCarryOverCount
      });
    }

    // 5. Generate AI encouragement/snark summary
    const summary = await reconcileEvening(
      updatedTasksList.map(t => ({
        title: t.title,
        category: t.category,
        status: t.status,
        carry_over_count: t.carry_over_count
      })),
      user.gemini_api_key || undefined
    );

    return NextResponse.json({
      success: true,
      tasks: updatedTasksList,
      summary
    });
  } catch (error: any) {
    console.error('Evening checkin API error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
