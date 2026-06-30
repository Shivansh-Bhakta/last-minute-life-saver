import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { 
  getUser, 
  getTasks, 
  createTask, 
  updateTask, 
  createSubtask, 
  createCheckIn, 
  getCategoryScores 
} from '@/lib/db';
import { parseIntent, decomposeTask } from '@/lib/agent';
import { scheduleTasks } from '@/lib/calendar';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { raw_input, transcribed_from_voice } = body;

    if (!raw_input) {
      return NextResponse.json({ error: 'raw_input is required' }, { status: 400 });
    }

    const user = getUser('default-user');
    const virtualNow = new Date(Date.now() + user.time_offset_ms);
    const createdIso = virtualNow.toISOString();

    // 1. Audit check-in text
    const checkinId = randomUUID();
    createCheckIn({
      id: checkinId,
      user_id: 'default-user',
      type: 'morning',
      raw_input,
      transcribed_from_voice: transcribed_from_voice ? 1 : 0,
      created_at: createdIso
    });

    // 2. Parse daily intentions using Agent
    const extractedTasks = await parseIntent(raw_input, user.gemini_api_key || undefined);

    // 3. Process extraction and decompose vague tasks
    const newTasks: any[] = [];
    
    for (const ext of extractedTasks) {
      const taskId = randomUUID();
      const taskItem: any = {
        id: taskId,
        user_id: 'default-user',
        title: ext.title,
        category: ext.category,
        estimated_minutes: ext.estimated_minutes,
        deadline: ext.deadline || undefined,
        status: 'pending',
        carry_over_count: 0,
        source: 'morning',
        created_at: createdIso,
        subtasks: []
      };

      if (ext.is_vague) {
        // Decompose vague task into subtasks
        const subtasks = await decomposeTask(ext.title, user.gemini_api_key || undefined);
        for (const sub of subtasks) {
          const subId = randomUUID();
          taskItem.subtasks.push({
            id: subId,
            task_id: taskId,
            title: sub.title,
            estimated_minutes: sub.estimated_minutes,
            status: 'pending'
          });
        }
      }
      newTasks.push(taskItem);
    }

    // 4. Fetch existing unfinished tasks (carried over or pending from previous days)
    const dbTasks = getTasks('default-user');
    const existingUnfinished = dbTasks.filter(t => 
      t.status === 'carried_over' || 
      (t.status === 'pending' && t.source !== 'calendar')
    );

    // 5. Combine and schedule
    // Map existing unfinished tasks into scheduling list (retaining their ids)
    const tasksToSchedule: any[] = [
      ...existingUnfinished,
      ...newTasks.map(t => ({
        id: t.id,
        user_id: t.user_id,
        title: t.title,
        category: t.category,
        estimated_minutes: t.estimated_minutes,
        deadline: t.deadline,
        status: t.status,
        carry_over_count: t.carry_over_count,
        source: t.source,
        created_at: t.created_at
      }))
    ];

    const categoryScores = getCategoryScores('default-user');
    const scheduled = scheduleTasks(
      tasksToSchedule,
      categoryScores,
      user.morning_time,
      user.evening_time,
      virtualNow
    );

    // Save scheduled tasks to database
    for (const t of scheduled) {
      // Check if it exists in db
      const isExisting = existingUnfinished.some(ext => ext.id === t.id);
      
      if (isExisting) {
        // Update existing task scheduled start/end and priority score
        updateTask(t.id, {
          scheduled_start: t.scheduled_start,
          scheduled_end: t.scheduled_end,
          priority_score: t.priority_score
        });
      } else {
        // Insert new task
        createTask(t);
        // Find in newTasks to insert subtasks
        const match = newTasks.find(nt => nt.id === t.id);
        if (match && match.subtasks.length > 0) {
          for (const sub of match.subtasks) {
            createSubtask(sub);
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      tasks: scheduled.map(t => {
        // Attach subtasks for frontend display
        const match = newTasks.find(nt => nt.id === t.id);
        const dbSubtasks = match ? match.subtasks : [];
        return {
          ...t,
          subtasks: dbSubtasks
        };
      })
    });
  } catch (error: any) {
    console.error('Morning checkin API error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
