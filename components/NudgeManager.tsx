'use client';

import React, { useEffect, useState, useRef } from 'react';
import { Task } from '@/lib/db';

interface NudgeManagerProps {
  tasks: Task[];
  timeOffsetMs: number;
  onUpdateTask: (taskId: string, updates: Partial<Task>) => void;
}

interface ActiveToast {
  id: string;
  title: string;
  message: string;
  timeRange: string;
}

export default function NudgeManager({ tasks, timeOffsetMs, onUpdateTask }: NudgeManagerProps) {
  const [activeToast, setActiveToast] = useState<ActiveToast | null>(null);
  const nudgedTaskIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    // 1. Request notification permissions
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  useEffect(() => {
    const checkNudges = () => {
      const virtualNow = new Date(Date.now() + timeOffsetMs);
      const currentTime = virtualNow.getTime();

      // Find tasks scheduled today that are pending
      tasks.forEach(task => {
        if (!task.scheduled_start || !task.scheduled_end || task.status !== 'pending') return;

        // Skip if already nudged in this session
        if (nudgedTaskIds.current.has(task.id)) return;

        const start = new Date(task.scheduled_start).getTime();
        const end = new Date(task.scheduled_end).getTime();

        // Nudge triggers if current virtual time is within 5 minutes of start, or has just crossed start time (but not ended yet)
        const fiveMins = 5 * 60 * 1000;
        const isNearStart = currentTime >= start - fiveMins && currentTime <= start + fiveMins;

        if (isNearStart) {
          nudgedTaskIds.current.add(task.id);

          const startStr = new Date(task.scheduled_start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const endStr = new Date(task.scheduled_end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const timeRange = `${startStr} - ${endStr}`;
          const message = `You scheduled this block for "${task.title}". Time to get started!`;

          // Fire Web Notification
          if ('Notification' in window && Notification.permission === 'granted') {
            new Notification(`Task Scheduled: ${task.title}`, {
              body: `${timeRange}\n${message}`,
              icon: '/favicon.ico'
            });
          }

          // Trigger in-app glassmorphic toast
          setActiveToast({
            id: task.id,
            title: task.title,
            message,
            timeRange
          });
        }
      });
    };

    checkNudges();
    
    // Check every 10 seconds
    const interval = setInterval(checkNudges, 10000);
    return () => clearInterval(interval);
  }, [tasks, timeOffsetMs]);

  const handleStartTask = (taskId: string) => {
    // When starting a task, we mark it done (or keep active). For simplicity of the check-in loop, we check it off
    onUpdateTask(taskId, { status: 'done' });
    setActiveToast(null);
  };

  if (!activeToast) return null;

  return (
    <div className="fixed bottom-4 right-4 z-40 max-w-sm w-full overflow-hidden rounded-xl border border-violet-500/30 bg-zinc-900/90 backdrop-blur-xl p-4 shadow-2xl animate-bounce">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-violet-500 animate-ping"></span>
            <span className="text-[10px] uppercase font-extrabold tracking-widest text-violet-400">Context Nudge</span>
          </div>
          <h4 className="text-sm font-bold text-white mt-1.5 leading-tight">{activeToast.title}</h4>
          <span className="text-[10px] text-zinc-500 font-semibold block mt-0.5">{activeToast.timeRange}</span>
          <p className="text-xs text-zinc-400 mt-2 leading-relaxed">{activeToast.message}</p>
        </div>
        <button 
          onClick={() => setActiveToast(null)}
          className="text-zinc-500 hover:text-zinc-300 font-bold text-xs"
        >
          ✕
        </button>
      </div>

      <div className="mt-4 flex gap-2 justify-end">
        <button
          onClick={() => setActiveToast(null)}
          className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200 font-semibold rounded-lg bg-zinc-800/50 hover:bg-zinc-800 transition-colors cursor-pointer"
        >
          Snooze
        </button>
        <button
          onClick={() => handleStartTask(activeToast.id)}
          className="px-3.5 py-1.5 text-xs text-white font-bold bg-violet-600 hover:bg-violet-700 transition-colors rounded-lg shadow-md cursor-pointer"
        >
          Start now
        </button>
      </div>
    </div>
  );
}
