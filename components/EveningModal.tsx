'use client';

import React, { useState, useEffect } from 'react';
import SpeechInput from './SpeechInput';
import { Task } from '@/lib/db';

interface EveningModalProps {
  userSettings: any;
  onSuccess: (summary: string) => void;
  timeOffsetMs: number;
}

export default function EveningModal({ userSettings, onSuccess, timeOffsetMs }: EveningModalProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [todaysTasks, setTodaysTasks] = useState<(Task & { subtasks: any[] })[]>([]);
  const [taskUpdates, setTaskUpdates] = useState<Record<string, 'done' | 'carried_over'>>({});
  const [isSnoozed, setIsSnoozed] = useState(false);
  const [reconciledSummary, setReconciledSummary] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Check if evening gate should trigger
  useEffect(() => {
    const checkGate = async () => {
      const virtualNow = new Date(Date.now() + timeOffsetMs);
      const todayStr = virtualNow.toISOString().split('T')[0];

      // Check if snooze is active
      const localSnooze = localStorage.getItem('evening_snooze_until');
      if (localSnooze) {
        const snoozeDate = new Date(localSnooze);
        if (virtualNow < snoozeDate) {
          setIsOpen(false);
          return;
        }
      }

      // 1. Fetch tasks
      const res = await fetch('/api/tasks');
      if (!res.ok) return;
      const tasks: (Task & { subtasks: any[] })[] = await res.json();

      // Find tasks scheduled/active today that are NOT done
      const todayTasks = tasks.filter(t => {
        if (!t.scheduled_start) return false;
        const dateStr = t.scheduled_start.split('T')[0];
        return dateStr === todayStr;
      });

      // Filter tasks that are pending or carried_over (i.e. not marked done in database yet)
      const pendingToday = todayTasks.filter(t => t.status !== 'done');

      // We only show the gate if:
      // - Morning check-in happened (there are todayTasks on the calendar)
      // - There is at least one task that isn't fully closed out (or we haven't done evening check-in today)
      // - We are past evening_time
      const eveningTime = userSettings.evening_time || '20:00';
      const [eHours, eMins] = eveningTime.split(':').map(Number);
      const eveningGateTime = new Date(virtualNow);
      eveningGateTime.setHours(eHours, eMins, 0, 0);

      // Check if user already completed evening check-in today (by looking at checkins audit)
      // For simplicity in UI, if no pending tasks remain, we don't block. 
      // If we are past evening gate, and we still have tasks pending today, show the overlay.
      if (virtualNow >= eveningGateTime && pendingToday.length > 0) {
        setTodaysTasks(pendingToday);
        setIsOpen(true);

        // Prepopulate checkbox mapping
        const initialUpdates: Record<string, 'done' | 'carried_over'> = {};
        pendingToday.forEach(t => {
          initialUpdates[t.id] = taskUpdates[t.id] || 'carried_over';
        });
        setTaskUpdates(initialUpdates);
      } else {
        setIsOpen(false);
      }
    };

    checkGate();

    // Re-check periodically
    const timer = setInterval(checkGate, 10000);
    return () => clearInterval(timer);
  }, [userSettings, timeOffsetMs, taskUpdates]);

  const toggleTaskStatus = (taskId: string) => {
    setTaskUpdates(prev => ({
      ...prev,
      [taskId]: prev[taskId] === 'done' ? 'carried_over' : 'done'
    }));
  };

  const handleSnooze = async () => {
    try {
      const res = await fetch('/api/checkin/snooze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'evening' })
      });
      const data = await res.json();
      if (data.success) {
        localStorage.setItem('evening_snooze_until', data.snooze_until);
        setIsOpen(false);

        if (data.penalty_applied) {
          alert(`⚠️ SNOOZE LOCKED: Second snooze today! All pending tasks have received a carry-over penalty count.`);
        } else {
          alert('Snoozed evening confession for 30 minutes (Free Daily Snooze used).');
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSpeechTranscript = async (transcript: string) => {
    setInputText(transcript);
    setIsLoading(true);

    try {
      // Send speech raw input to API to automatically resolve checkboxes
      const res = await fetch('/api/checkin/evening', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          raw_input: transcript,
          task_updates: {}, // empty so Gemini resolves it
          transcribed_from_voice: true
        })
      });
      const data = await res.json();

      if (data.success) {
        // Build resolved statuses into UI
        const newUpdates = { ...taskUpdates };
        data.tasks.forEach((t: any) => {
          newUpdates[t.id] = t.status;
        });
        setTaskUpdates(newUpdates);
        setReconciledSummary(data.summary);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmitConfession = async () => {
    setIsLoading(true);

    try {
      // Explicitly send manual updates
      const res = await fetch('/api/checkin/evening', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          raw_input: inputText || 'Manual checkbox update',
          task_updates: taskUpdates,
          transcribed_from_voice: false
        })
      });
      const data = await res.json();

      if (data.success) {
        setReconciledSummary(data.summary);
      }
    } catch (err) {
      console.error(err);
      alert('Error saving confession.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCloseReconciliation = () => {
    onSuccess(reconciledSummary || 'Concluded checkin.');
    setIsOpen(false);
    setReconciledSummary(null);
    setInputText('');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/90 backdrop-blur-xl">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl glass-panel border-zinc-800 shadow-2xl">
        {reconciledSummary ? (
          // AI Confession summary screen
          <div className="p-8 flex flex-col gap-6 text-center items-center">
            <span className="text-3xl">🧘‍♂️</span>
            <div className="flex flex-col gap-2">
              <h2 className="text-2xl font-black text-white text-glow-emerald">Confession Logged</h2>
              <span className="text-xs uppercase font-extrabold tracking-widest text-emerald-400 mt-1">Conscience status: recorded</span>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 text-sm text-zinc-300 italic max-w-lg leading-relaxed">
              "{reconciledSummary}"
            </div>

            <button
              onClick={handleCloseReconciliation}
              className="px-8 py-3 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white rounded-xl font-bold tracking-wide transition-all shadow-lg shadow-emerald-500/10 cursor-pointer text-sm"
            >
              Rest and prepare for tomorrow
            </button>
          </div>
        ) : (
          // Confession details input
          <div className="p-8 flex flex-col gap-6">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs uppercase font-extrabold tracking-widest text-rose-400">Ritual Gate 02</span>
                <h2 className="text-3xl font-black tracking-tight text-white mt-1">Evening Confession</h2>
                <p className="text-sm text-zinc-400 mt-1">Check completed tasks. Incomplete tasks will receive carry penalties.</p>
              </div>
              <button
                onClick={handleSnooze}
                className="px-3 py-1.5 text-xs font-semibold text-zinc-400 hover:text-white border border-zinc-700 hover:border-zinc-500 bg-zinc-900 rounded-lg cursor-pointer transition-colors"
              >
                Snooze 30m
              </button>
            </div>

            {/* Todays tasks checklists */}
            <div className="flex flex-col gap-3 max-h-60 overflow-y-auto pr-1">
              <label className="text-xs text-zinc-400 font-bold uppercase tracking-wider">Today's commitment ledger</label>
              {todaysTasks.map(t => (
                <div 
                  key={t.id}
                  onClick={() => toggleTaskStatus(t.id)}
                  className={`p-4 rounded-xl border flex items-center justify-between cursor-pointer transition-all duration-200 ${
                    taskUpdates[t.id] === 'done'
                      ? 'bg-emerald-950/20 border-emerald-500/50 hover:bg-emerald-950/30'
                      : 'bg-zinc-900/50 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                      taskUpdates[t.id] === 'done'
                        ? 'bg-emerald-500 border-emerald-500 text-white'
                        : 'border-zinc-700 bg-zinc-950'
                    }`}>
                      {taskUpdates[t.id] === 'done' && (
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" className="w-3.5 h-3.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                      )}
                    </div>
                    <div className="flex flex-col">
                      <span className={`text-sm font-semibold transition-all ${
                        taskUpdates[t.id] === 'done' ? 'text-zinc-400 line-through' : 'text-zinc-200'
                      }`}>{t.title}</span>
                      <span className="text-[10px] text-zinc-500 uppercase font-medium tracking-wide mt-0.5">{t.category} • {t.estimated_minutes} mins</span>
                    </div>
                  </div>
                  {t.carry_over_count > 0 && (
                    <span className="text-[10px] bg-violet-950 text-violet-400 border border-violet-900/50 px-2 py-0.5 rounded-full font-bold">
                      {t.carry_over_count}x carried
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* Speech to resolution inputs */}
            <div className="flex flex-col gap-4 border-t border-zinc-900 pt-5">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-zinc-400 font-bold uppercase tracking-wider">Voice resolve or type summary</label>
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="e.g. I did my report, but couldn't get to the gym."
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500 transition-colors"
                />
              </div>

              <div className="flex flex-col items-center gap-3">
                <SpeechInput
                  onTranscript={handleSpeechTranscript}
                  placeholder="Speak your confession (e.g. 'I finished task A but missed task B')"
                />
              </div>

              <button
                type="button"
                onClick={handleSubmitConfession}
                disabled={isLoading}
                className="w-full py-3.5 bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 text-white rounded-xl font-bold tracking-wide transition-all shadow-lg shadow-rose-500/10 cursor-pointer text-sm"
              >
                {isLoading ? 'Processing confession...' : 'Confess & update commitment scores'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
