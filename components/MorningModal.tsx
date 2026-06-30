'use client';

import React, { useState, useEffect } from 'react';
import SpeechInput from './SpeechInput';
import { Task } from '@/lib/db';

interface MorningModalProps {
  userSettings: any;
  onSuccess: (scheduledTasks: Task[]) => void;
  timeOffsetMs: number;
}

export default function MorningModal({ userSettings, onSuccess, timeOffsetMs }: MorningModalProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [carriedOverTasks, setCarriedOverTasks] = useState<Task[]>([]);
  const [snoozedUntil, setSnoozedUntil] = useState<string | null>(null);
  
  // Loading status steps
  const [loadingStep, setLoadingStep] = useState<number>(-1);
  const loadingMessages = [
    'Parsing your intentions...',
    'Decomposing vague tasks into subtasks...',
    'Querying category scores & habits...',
    'Algorithmically scheduling timeline...',
    'Writing to commitment ledger...'
  ];

  // Check if morning gate should trigger
  useEffect(() => {
    const checkGate = async () => {
      // 1. Fetch current virtual date
      const virtualNow = new Date(Date.now() + timeOffsetMs);
      const todayStr = virtualNow.toISOString().split('T')[0];

      // 2. Fetch all tasks to see if morning check-in has occurred
      const res = await fetch('/api/tasks');
      if (!res.ok) return;
      const tasks: (Task & { subtasks: any[] })[] = await res.json();

      // Find tasks created/scheduled for today
      const todayTasks = tasks.filter(t => {
        if (!t.scheduled_start) return false;
        return t.scheduled_start.split('T')[0] === todayStr;
      });

      // Filter carried-over tasks from previous days to display in the modal
      const carried = tasks.filter(t => t.status === 'carried_over' || (t.status === 'pending' && t.source !== 'calendar'));
      setCarriedOverTasks(carried);

      // Check if morning gate time has passed today
      const morningTime = userSettings.morning_time || '08:00';
      const [mHours, mMins] = morningTime.split(':').map(Number);
      const morningGateTime = new Date(virtualNow);
      morningGateTime.setHours(mHours, mMins, 0, 0);

      // Check if snooze is active
      const localSnooze = localStorage.getItem('morning_snooze_until');
      if (localSnooze) {
        const snoozeDate = new Date(localSnooze);
        if (virtualNow < snoozeDate) {
          setSnoozedUntil(localSnooze);
          setIsOpen(false);
          return;
        }
      }

      // If we are past morning gate time, and there are NO tasks scheduled for today, trigger gate
      if (virtualNow >= morningGateTime && todayTasks.length === 0) {
        setIsOpen(true);
      } else {
        setIsOpen(false);
      }
    };

    checkGate();

    // Re-check periodically
    const timer = setInterval(checkGate, 10000);
    return () => clearInterval(timer);
  }, [userSettings, timeOffsetMs]);

  // Loading animation simulation
  useEffect(() => {
    if (loadingStep >= 0 && loadingStep < loadingMessages.length) {
      const interval = setTimeout(() => {
        setLoadingStep(prev => prev + 1);
      }, 1200 + Math.random() * 800); // 1.2s - 2s per step
      return () => clearTimeout(interval);
    }
  }, [loadingStep]);

  const handleSnooze = async () => {
    try {
      const res = await fetch('/api/checkin/snooze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'morning' })
      });
      const data = await res.json();
      if (data.success) {
        localStorage.setItem('morning_snooze_until', data.snooze_until);
        setSnoozedUntil(data.snooze_until);
        setIsOpen(false);

        if (data.penalty_applied) {
          alert(`⚠️ SNOOZE LOCKED: This is your second snooze today! All ${data.penalized_tasks_count} pending tasks have received a carry-over penalty count.`);
        } else {
          alert('Snoozed morning check-in for 30 minutes (Free Daily Snooze used).');
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim()) return;

    setLoadingStep(0);

    try {
      const res = await fetch('/api/checkin/morning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw_input: inputText })
      });
      const data = await res.json();

      // Ensure loading completes
      setLoadingStep(loadingMessages.length);
      setTimeout(() => {
        if (data.success) {
          onSuccess(data.tasks);
          setIsOpen(false);
          setLoadingStep(-1);
          setInputText('');
        } else {
          alert('Failed to parse: ' + (data.error || 'Unknown error'));
          setLoadingStep(-1);
        }
      }, 500);
    } catch (error) {
      console.error(error);
      alert('Error during morning check-in');
      setLoadingStep(-1);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/90 backdrop-blur-xl">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl glass-panel border-zinc-800 shadow-2xl">
        {loadingStep >= 0 ? (
          // LLM Agent loading screen
          <div className="flex flex-col items-center justify-center py-20 px-10 text-center gap-6">
            <div className="relative w-16 h-16">
              <div className="absolute inset-0 rounded-full border-4 border-violet-500/20 border-t-violet-500 animate-spin"></div>
              <div className="absolute inset-2 rounded-full border-4 border-emerald-500/20 border-b-emerald-500 animate-spin" style={{ animationDirection: 'reverse' }}></div>
            </div>
            
            <div className="flex flex-col gap-2">
              <h3 className="text-xl font-bold tracking-tight text-glow-violet">Agent Processing Intention</h3>
              <p className="text-zinc-400 text-sm animate-pulse min-h-[24px]">
                {loadingStep < loadingMessages.length ? loadingMessages[loadingStep] : 'Finalizing tasks...'}
              </p>
            </div>
            
            {/* Progress bar */}
            <div className="w-full max-w-xs bg-zinc-800 h-1.5 rounded-full overflow-hidden">
              <div 
                className="bg-gradient-to-r from-violet-500 to-emerald-500 h-full transition-all duration-500"
                style={{ width: `${(loadingStep / loadingMessages.length) * 100}%` }}
              ></div>
            </div>
          </div>
        ) : (
          // Main morning input
          <div className="p-8 flex flex-col gap-6">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs uppercase font-extrabold tracking-widest text-violet-400">Ritual Gate 01</span>
                <h2 className="text-3xl font-black tracking-tight text-white mt-1">Morning Intention</h2>
                <p className="text-sm text-zinc-400 mt-1">Struggles will be scheduled first. Commit your goals for today.</p>
              </div>
              <button 
                onClick={handleSnooze}
                className="px-3 py-1.5 text-xs font-semibold text-zinc-400 hover:text-white border border-zinc-700 hover:border-zinc-500 bg-zinc-900 rounded-lg cursor-pointer transition-colors"
              >
                Snooze 30m
              </button>
            </div>

            {/* Carried over tasks notice */}
            {carriedOverTasks.length > 0 && (
              <div className="rounded-lg bg-violet-950/20 border border-violet-900/30 p-4 flex flex-col gap-2">
                <span className="text-xs font-bold text-violet-400 uppercase tracking-wider flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                    <path fillRule="evenodd" d="M15.312 11.424a5.5 5.5 0 0 1-9.201 2.466l-.012-.01a.75.75 0 0 1 1.05-1.077l.007.007a4 4 0 0 0 6.694-1.815.75.75 0 1 1 1.462.429ZM4.688 8.576a5.5 5.5 0 0 1 9.201-2.466l.012.01a.75.75 0 1 1-1.05 1.077l-.007-.007a4 4 0 0 0-6.694 1.815.75.75 0 1 1-1.462-.429Z" clipRule="evenodd" />
                    <path fillRule="evenodd" d="M9.493 2.81a.75.75 0 0 1 .7 0l5.25 3A.75.75 0 0 1 15 7.12v5.76a.75.75 0 0 1-.357.641l-5.25 3a.75.75 0 0 1-.7 0l-5.25-3a.75.75 0 0 1-.393-.641V7.12a.75.75 0 0 1 .357-.64l5.25-3ZM10 4.3 5.75 6.73v4.86L10 14.02l4.25-2.43V6.73L10 4.3Z" clipRule="evenodd" />
                  </svg>
                  Carried Over Tasks ({carriedOverTasks.length})
                </span>
                <ul className="text-xs text-zinc-400 divide-y divide-zinc-900">
                  {carriedOverTasks.map(t => (
                    <li key={t.id} className="py-1.5 flex justify-between">
                      <span className="truncate">{t.title}</span>
                      <span className={`font-semibold shrink-0 ml-2 ${t.carry_over_count >= 2 ? 'text-red-400' : 'text-zinc-500'}`}>
                        {t.carry_over_count}x carried over {t.carry_over_count >= 2 ? '🔥 priority boosted!' : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Inputs */}
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-zinc-400 font-bold uppercase tracking-wider">What are your intentions today?</label>
                <textarea
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="e.g. I need to write my report by 3pm, go to the gym for an hour, and finish coding the login system."
                  rows={4}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500 resize-none transition-colors"
                ></textarea>
              </div>

              {/* Voice capture option */}
              <div className="border-t border-zinc-900 pt-4 flex flex-col items-center gap-3">
                <SpeechInput
                  onTranscript={(transcript) => setInputText(prev => (prev ? `${prev} ${transcript}` : transcript))}
                  placeholder="Speak your intentions..."
                />
              </div>

              {/* Action buttons */}
              <button
                type="submit"
                disabled={!inputText.trim()}
                className={`w-full py-3.5 rounded-xl font-bold tracking-wide transition-all shadow-lg text-sm cursor-pointer ${
                  inputText.trim() 
                    ? 'bg-gradient-to-r from-violet-500 to-indigo-600 hover:from-violet-600 hover:to-indigo-700 text-white shadow-violet-500/10'
                    : 'bg-zinc-850 text-zinc-500 border border-zinc-850 cursor-not-allowed'
                }`}
              >
                Engage commitment ritual
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
