import { Task, CategoryScore } from './db';

export interface TimeBlock {
  start: Date;
  end: Date;
}

// Format date to YYYY-MM-DD
export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Parse HH:MM into a Date object on a given day
export function parseTimeOnDay(date: Date, timeStr: string): Date {
  const [hours, minutes] = timeStr.split(':').map(Number);
  const newDate = new Date(date);
  newDate.setHours(hours, minutes, 0, 0);
  return newDate;
}

/**
 * Calculates priority score for scheduling order
 */
export function calculatePriorityScore(
  task: { carry_over_count: number; deadline?: string },
  completionRate: number,
  virtualNow: Date
): number {
  const carryOverWeight = task.carry_over_count * 2.0;
  const completionRateWeight = completionRate * 1.5;
  
  let urgencyScore = 0;
  if (task.deadline) {
    const deadlineDate = new Date(task.deadline);
    const diffMs = deadlineDate.getTime() - virtualNow.getTime();
    const diffMins = diffMs / (1000 * 60);

    if (diffMins > 0) {
      // Shorter time to deadline = higher score. Capped at 24 hours.
      urgencyScore = Math.max(0, (1440 - diffMins) / 60);
    } else {
      // Overdue deadline gets maximum urgency
      urgencyScore = 24.0;
    }
  }

  // Priority formula: Carry-over count, negative completion rates (struggled categories higher), and urgency
  return carryOverWeight - completionRateWeight + urgencyScore;
}

/**
 * Schedules list of tasks in the user's free blocks today
 */
export function scheduleTasks(
  tasksToSchedule: Task[],
  categoryScores: CategoryScore[],
  morningTimeStr: string,
  eveningTimeStr: string,
  virtualNow: Date
): Task[] {
  // Get active bounds for today
  const todayDateStr = formatLocalDate(virtualNow);
  const dayStart = parseTimeOnDay(virtualNow, morningTimeStr);
  const dayEnd = parseTimeOnDay(virtualNow, eveningTimeStr);

  // Determine starting point for scheduling (start at dayStart or virtualNow, whichever is later)
  let currentTimeCursor = new Date(virtualNow > dayStart ? virtualNow : dayStart);
  // Round cursor up to next 15-minute mark
  const mins = currentTimeCursor.getMinutes();
  const remainder = mins % 15;
  if (remainder > 0) {
    currentTimeCursor.setMinutes(mins + (15 - remainder), 0, 0);
  } else {
    currentTimeCursor.setSeconds(0, 0);
  }

  // Separate fixed events from tasks that need scheduling
  // Fixed events are already scheduled tasks that are locked (e.g. from Google Calendar or manually set)
  const fixedEvents: TimeBlock[] = tasksToSchedule
    .filter(t => t.scheduled_start && t.scheduled_end && (t.source === 'calendar' || t.status === 'done'))
    .map(t => ({
      start: new Date(t.scheduled_start!),
      end: new Date(t.scheduled_end!)
    }))
    .sort((a, b) => a.start.getTime() - b.start.getTime());

  // Tasks that actually need scheduler assignment
  const dynamicTasks = tasksToSchedule.filter(t => !t.scheduled_start || (t.source !== 'calendar' && t.status !== 'done'));

  // Calculate priorities and sort dynamic tasks
  const tasksWithPriority = dynamicTasks.map(task => {
    const scoreRow = categoryScores.find(s => s.category === task.category);
    const rate = scoreRow ? scoreRow.completion_rate : 1.0;
    const priority = calculatePriorityScore(task, rate, virtualNow);
    return { ...task, priority_score: priority };
  });

  // Sort descending by priority_score
  tasksWithPriority.sort((a, b) => b.priority_score - a.priority_score);

  const scheduledTasks: Task[] = [
    // Keep already fixed/locked events as-is
    ...tasksToSchedule.filter(t => t.scheduled_start && t.scheduled_end && (t.source === 'calendar' || t.status === 'done'))
  ];

  // Helper to check if a block conflicts with fixed events
  const hasConflict = (start: Date, end: Date): boolean => {
    return fixedEvents.some(event => {
      return (start < event.end && end > event.start);
    });
  };

  // Algorithmic greedy slot finder
  for (const task of tasksWithPriority) {
    let durationMins = task.estimated_minutes;
    let scheduled = false;

    // Scan forward in 15 minute increments to find a conflict-free block
    while (currentTimeCursor < dayEnd) {
      const blockStart = new Date(currentTimeCursor);
      const blockEnd = new Date(blockStart.getTime() + durationMins * 60 * 1000);

      // Make sure it fits before evening cutoff and doesn't conflict
      if (blockEnd <= dayEnd && !hasConflict(blockStart, blockEnd)) {
        task.scheduled_start = blockStart.toISOString();
        task.scheduled_end = blockEnd.toISOString();
        scheduledTasks.push(task);

        // Advance cursor to end of this scheduled block
        currentTimeCursor = new Date(blockEnd);
        scheduled = true;
        break;
      }

      // Slide cursor forward 15 minutes
      currentTimeCursor.setMinutes(currentTimeCursor.getMinutes() + 15);
    }

    if (!scheduled) {
      // If day is full, schedule task as overflow directly at the end or keep it unscheduled
      task.scheduled_start = undefined;
      task.scheduled_end = undefined;
      scheduledTasks.push(task);
    }
  }

  return scheduledTasks;
}
