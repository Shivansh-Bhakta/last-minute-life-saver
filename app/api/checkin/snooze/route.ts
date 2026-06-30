import { NextResponse } from 'next/server';
import { getUser, updateUser, getTasks, updateTask } from '@/lib/db';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { type } = body; // 'morning' or 'evening'

    const user = getUser('default-user');
    const virtualNow = new Date(Date.now() + user.time_offset_ms);
    const virtualDateStr = virtualNow.toISOString().split('T')[0];

    // Determine if snooze count needs daily reset
    let countToday = user.snooze_count_today;
    if (user.last_snooze_date !== virtualDateStr) {
      countToday = 0;
    }

    countToday += 1;

    // Save snooze state
    updateUser('default-user', {
      snooze_count_today: countToday,
      last_snooze_date: virtualDateStr,
      last_snooze_time: virtualNow.toISOString()
    });

    let penaltyApplied = false;
    let penalizedTasksCount = 0;

    // Apply carry-over penalty for second and subsequent snoozes
    if (countToday > 1) {
      penaltyApplied = true;
      // Fetch all tasks
      const allTasks = getTasks('default-user');
      
      // Filter tasks active/pending today
      const todayPendingTasks = allTasks.filter(t => {
        if (t.status === 'done') return false;
        if (!t.scheduled_start) return true; // Unscheduled tasks are pending
        const schedDate = t.scheduled_start.split('T')[0];
        return schedDate === virtualDateStr;
      });

      for (const t of todayPendingTasks) {
        updateTask(t.id, {
          carry_over_count: t.carry_over_count + 1
        });
      }
      penalizedTasksCount = todayPendingTasks.length;
    }

    // Calculate snooze duration: 30 minutes
    const snoozeDurationMs = 30 * 60 * 1000;
    const snoozeUntilIso = new Date(virtualNow.getTime() + snoozeDurationMs).toISOString();

    return NextResponse.json({
      success: true,
      snooze_count_today: countToday,
      penalty_applied: penaltyApplied,
      penalized_tasks_count: penalizedTasksCount,
      snooze_until: snoozeUntilIso
    });
  } catch (error: any) {
    console.error('Snooze API error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
