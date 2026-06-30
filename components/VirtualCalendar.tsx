'use client';

import React from 'react';
import { Task, Subtask } from '@/lib/db';

interface VirtualCalendarProps {
  tasks: (Task & { subtasks: Subtask[] })[];
  morningTime: string;
  eveningTime: string;
  virtualNow: Date;
  onUpdateTask: (taskId: string, updates: Partial<Task>) => void;
  onToggleSubtask: (subtaskId: string, currentStatus: string) => void;
}

export default function VirtualCalendar({
  tasks,
  morningTime,
  eveningTime,
  virtualNow,
  onUpdateTask,
  onToggleSubtask
}: VirtualCalendarProps) {
  
  const todayDateStr = virtualNow.toISOString().split('T')[0];

  // Parse day bounds
  const [mHours, mMins] = morningTime.split(':').map(Number);
  const [eHours, eMins] = eveningTime.split(':').map(Number);

  // Extend startHour/endHour to show late evening and fit everything nicely
  const startHour = Math.max(0, mHours - 1); // e.g. 7 AM
  const endHour = Math.min(24, Math.max(eHours + 3, 23)); // e.g. Show up to 11 PM or 3 hrs after evening time
  const totalHours = endHour - startHour;

  const rowHeight = 70; // 70px per hour
  const gridHeight = totalHours * rowHeight;

  // Filter tasks scheduled for today
  const todaysTasks = tasks.filter(t => {
    if (!t.scheduled_start) return false;
    return t.scheduled_start.split('T')[0] === todayDateStr;
  });

  // Calculate task positions (top percentage and height percentage)
  const getTaskStyle = (task: Task) => {
    if (!task.scheduled_start || !task.scheduled_end) return {};

    const start = new Date(task.scheduled_start);
    const end = new Date(task.scheduled_end);

    const startMins = start.getHours() * 60 + start.getMinutes();
    const dayStartMins = startHour * 60; // aligned to startHour:00
    const diffStartMins = startMins - dayStartMins;

    const durationMins = (end.getTime() - start.getTime()) / (1000 * 60);
    const totalDayMins = totalHours * 60;

    // Top position and height as percentages of the grid
    const topPct = (diffStartMins / totalDayMins) * 100;
    const heightPct = (durationMins / totalDayMins) * 100;

    return {
      top: `${Math.max(0, topPct)}%`,
      height: `${Math.max(10, heightPct)}%`,
      minHeight: '50px'
    };
  };

  const getCategoryColor = (category: string) => {
    const cat = category.toLowerCase();
    switch (cat) {
      case 'work':
        return 'border-violet-500 bg-violet-950/20 text-violet-400 hover:bg-violet-950/30';
      case 'study':
        return 'border-indigo-500 bg-indigo-950/20 text-indigo-400 hover:bg-indigo-950/30';
      case 'health':
        return 'border-emerald-500 bg-emerald-950/20 text-emerald-400 hover:bg-emerald-950/30';
      case 'finance':
        return 'border-amber-500 bg-amber-950/20 text-amber-400 hover:bg-amber-950/30';
      case 'chores':
        return 'border-cyan-500 bg-cyan-950/20 text-cyan-400 hover:bg-cyan-950/30';
      case 'admin':
        return 'border-blue-500 bg-blue-950/20 text-blue-400 hover:bg-blue-950/30';
      default:
        return 'border-zinc-500 bg-zinc-900/40 text-zinc-400 hover:bg-zinc-900/60';
    }
  };

  // Hours list for left axis labels
  const hourLabels = [];
  for (let i = startHour; i <= endHour; i++) {
    const label = i === 12 ? '12 PM' : i > 12 ? `${i - 12} PM` : `${i} AM`;
    hourLabels.push({ hour: i, label });
  }

  const formatTimeRange = (startStr: string, endStr: string) => {
    const s = new Date(startStr);
    const e = new Date(endStr);
    
    const formatTime = (d: Date) => {
      let hr = d.getHours();
      const mins = String(d.getMinutes()).padStart(2, '0');
      const ampm = hr >= 12 ? 'PM' : 'AM';
      hr = hr % 12 || 12;
      return `${hr}:${mins} ${ampm}`;
    };

    return `${formatTime(s)} - ${formatTime(e)}`;
  };

  return (
    <div className="flex flex-col h-full select-none">
      <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
        <div>
          <h3 className="text-lg font-black tracking-tight text-white">Daily Timeline</h3>
          <p className="text-xs text-zinc-500">Auto-scheduled sequence sorted by urgency and carry penalties</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
          <span className="text-xs text-zinc-400 font-semibold uppercase tracking-wider">Commitment Active</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto mt-4 pr-1 relative min-h-[500px] max-h-[700px]">
        {/* Left Hour Axis labels & Grid lines */}
        <div className="relative w-full flex" style={{ height: `${gridHeight}px` }}>
          {/* Axis Labels */}
          <div className="w-16 flex flex-col justify-between text-right pr-4 select-none">
            {hourLabels.map((hl, idx) => (
              <span key={idx} className="text-[10px] text-zinc-600 font-bold uppercase tracking-wider h-5 flex items-center justify-end">
                {hl.label}
              </span>
            ))}
          </div>

          {/* Grid Area */}
          <div className="flex-1 relative border-l border-zinc-800/80">
            {/* Grid Line rows */}
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
              {hourLabels.map((_, idx) => (
                <div key={idx} className="w-full border-t border-zinc-900 border-dashed" style={{ height: '0px' }}></div>
              ))}
            </div>

            {/* Task Event Cards (Positioned absolute) */}
            {todaysTasks.length === 0 ? (
              <div className="absolute inset-0 flex items-center justify-center text-center p-8">
                <div className="flex flex-col gap-2 max-w-xs">
                  <span className="text-2xl">⚡</span>
                  <span className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">No Scheduled Commitments</span>
                  <p className="text-xs text-zinc-600">State your morning intentions to populate today's timeline.</p>
                </div>
              </div>
            ) : (
              todaysTasks.map(t => (
                <div
                  key={t.id}
                  style={getTaskStyle(t)}
                  className={`absolute left-2 right-2 rounded-xl border p-3 flex flex-col justify-between shadow-md transition-all duration-300 ${getCategoryColor(
                    t.category
                  )} ${t.status === 'done' ? 'opacity-50 hover:opacity-75' : ''}`}
                >
                  <div className="flex flex-col gap-1 overflow-hidden">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col overflow-hidden">
                        <span className={`text-xs font-bold leading-tight truncate ${t.status === 'done' ? 'line-through text-zinc-500' : 'text-zinc-200'}`}>
                          {t.title}
                        </span>
                        <span className="text-[9px] font-semibold text-zinc-500 tracking-wide mt-0.5">
                          {formatTimeRange(t.scheduled_start!, t.scheduled_end!)}
                        </span>
                      </div>
                      
                      {/* Checkoff checkmark */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTask(t.id, { status: t.status === 'done' ? 'pending' : 'done' });
                        }}
                        className={`w-5 h-5 shrink-0 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                          t.status === 'done'
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'border-zinc-700 bg-zinc-950/50 text-transparent hover:border-zinc-500'
                        }`}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" className="w-3 h-3">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                      </button>
                    </div>

                    {/* Subtasks checklists inside the card if there are subtasks */}
                    {t.subtasks && t.subtasks.length > 0 && (
                      <div className="mt-2 flex flex-col gap-1">
                        {t.subtasks.map(sub => (
                          <div 
                            key={sub.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleSubtask(sub.id, sub.status);
                            }}
                            className="flex items-center gap-1.5 cursor-pointer text-[10px] text-zinc-400 hover:text-zinc-200"
                          >
                            <span className={`w-2.5 h-2.5 rounded-sm border flex items-center justify-center text-[7px] ${
                              sub.status === 'done' ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400' : 'border-zinc-700 bg-zinc-950'
                            }`}>
                              {sub.status === 'done' && '✓'}
                            </span>
                            <span className={sub.status === 'done' ? 'line-through text-zinc-500' : ''}>{sub.title}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-between items-center mt-2 pt-1 border-t border-zinc-800/30 text-[9px] font-bold uppercase tracking-wider text-zinc-500">
                    <span>{t.category}</span>
                    {t.carry_over_count > 0 && (
                      <span className="text-red-400">
                        {t.carry_over_count}x Carried Over
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
