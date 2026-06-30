import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { 
  getTasks, 
  createTask, 
  updateTask, 
  deleteTask, 
  getSubtasks, 
  createSubtask, 
  updateSubtask,
  getTask
} from '@/lib/db';

export async function GET() {
  try {
    const rawTasks = getTasks('default-user');
    
    // Fetch subtasks for each task
    const tasksWithSubtasks = rawTasks.map(task => {
      const subtasks = getSubtasks(task.id);
      return {
        ...task,
        subtasks
      };
    });

    return NextResponse.json(tasksWithSubtasks);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { 
      title, 
      category, 
      estimated_minutes, 
      deadline, 
      scheduled_start, 
      scheduled_end,
      source,
      subtasks // Array of strings (subtask titles) or object [{title, estimated_minutes}]
    } = body;

    if (!title) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    }

    const taskId = randomUUID();
    const normalizedCategory = (category || 'other').toLowerCase();

    // Create main task
    createTask({
      id: taskId,
      user_id: 'default-user',
      title,
      category: normalizedCategory,
      estimated_minutes: estimated_minutes || 30,
      deadline: deadline || undefined,
      status: 'pending',
      scheduled_start: scheduled_start || undefined,
      scheduled_end: scheduled_end || undefined,
      source: source || 'morning',
      created_at: new Date().toISOString()
    });

    // Create subtasks if any
    const createdSubtasks = [];
    if (subtasks && Array.isArray(subtasks)) {
      for (const sub of subtasks) {
        const subId = randomUUID();
        const subTitle = typeof sub === 'string' ? sub : sub.title;
        const subMinutes = typeof sub === 'string' ? 15 : (sub.estimated_minutes || 15);
        
        const subtaskItem = {
          id: subId,
          task_id: taskId,
          title: subTitle,
          estimated_minutes: subMinutes,
          status: 'pending' as const
        };
        createSubtask(subtaskItem);
        createdSubtasks.push(subtaskItem);
      }
    }

    const createdTask = {
      id: taskId,
      user_id: 'default-user',
      title,
      category: normalizedCategory,
      estimated_minutes: estimated_minutes || 30,
      deadline,
      status: 'pending',
      carry_over_count: 0,
      scheduled_start,
      scheduled_end,
      source: source || 'morning',
      priority_score: 0.0,
      created_at: new Date().toISOString(),
      subtasks: createdSubtasks
    };

    return NextResponse.json(createdTask);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const { type, id, updates } = body;

    if (!id || !type) {
      return NextResponse.json({ error: 'ID and type (task/subtask) are required' }, { status: 400 });
    }

    if (type === 'task') {
      updateTask(id, updates);
      
      // Cascade rules for task status
      if (updates.status === 'done') {
        // Mark all subtasks as done
        const subtasks = getSubtasks(id);
        for (const sub of subtasks) {
          updateSubtask(sub.id, { status: 'done' });
        }
      } else if (updates.status === 'pending') {
        // Mark all subtasks as pending
        const subtasks = getSubtasks(id);
        for (const sub of subtasks) {
          updateSubtask(sub.id, { status: 'pending' });
        }
      }

      const updated = getTask(id);
      return NextResponse.json({ success: true, task: updated });
    } 
    
    if (type === 'subtask') {
      updateSubtask(id, updates);

      // Check parent task status based on subtasks
      // Retrieve subtask to get parent task ID
      const db = require('@/lib/db');
      const allSubtasks = db.getDb().prepare('SELECT * FROM subtasks WHERE id = ?').get(id);
      
      if (allSubtasks) {
        const taskId = allSubtasks.task_id;
        const siblingSubtasks = getSubtasks(taskId);
        const allDone = siblingSubtasks.every(s => s.status === 'done');
        const anyDone = siblingSubtasks.some(s => s.status === 'done');
        
        const parentTask = getTask(taskId);
        if (parentTask) {
          if (allDone && parentTask.status !== 'done') {
            updateTask(taskId, { status: 'done' });
          } else if (!allDone && parentTask.status === 'done') {
            updateTask(taskId, { status: 'pending' });
          }
        }
      }

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Invalid type. Use task or subtask' }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'ID parameter is required' }, { status: 400 });
    }

    deleteTask(id);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
