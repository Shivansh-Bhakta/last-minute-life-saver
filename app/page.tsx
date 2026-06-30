'use client';

import React, { useState, useEffect } from 'react';
import VirtualCalendar from '@/components/VirtualCalendar';
import MorningModal from '@/components/MorningModal';
import EveningModal from '@/components/EveningModal';
import NudgeManager from '@/components/NudgeManager';
import TimeTravelWidget from '@/components/TimeTravelWidget';
import { Task, Subtask, User, CategoryScore } from '@/lib/db';

export default function Dashboard() {
  const [profile, setProfile] = useState<User | null>(null);
  const [categoryScores, setCategoryScores] = useState<CategoryScore[]>([]);
  const [tasks, setTasks] = useState<(Task & { subtasks: Subtask[] })[]>([]);
  const [recommendations, setRecommendations] = useState<string>('');
  const [loadingRecs, setLoadingRecs] = useState(false);
  const [streak, setStreak] = useState(0);

  // Tab State: 'ai' | 'block' | 'settings'
  const [activeTab, setActiveTab] = useState<'ai' | 'block' | 'settings'>('ai');

  // Settings form fields
  const [settingsName, setSettingsName] = useState('');
  const [settingsMorning, setSettingsMorning] = useState('08:00');
  const [settingsEvening, setSettingsEvening] = useState('20:00');
  const [settingsKey, setSettingsKey] = useState('');

  // Fixed event creator form fields
  const [fixedTitle, setFixedTitle] = useState('');
  const [fixedCategory, setFixedCategory] = useState('work');
  const [fixedStart, setFixedStart] = useState('10:00');
  const [fixedEnd, setFixedEnd] = useState('11:00');

  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const triggerRefresh = () => setRefreshTrigger(prev => prev + 1);

  // Load profile and task details
  useEffect(() => {
    const fetchData = async () => {
      try {
        const profileRes = await fetch('/api/profile');
        if (profileRes.ok) {
          const data = await profileRes.json();
          setProfile(data.user);
          setCategoryScores(data.categoryScores || []);
          
          setSettingsName(data.user.name);
          setSettingsMorning(data.user.morning_time);
          setSettingsEvening(data.user.evening_time);
          setSettingsKey(data.user.gemini_api_key || '');
        }

        const tasksRes = await fetch('/api/tasks');
        if (tasksRes.ok) {
          const tasksData = await tasksRes.json();
          setTasks(tasksData);
        }
      } catch (err) {
        console.error('Failed to load dashboard data:', err);
      }
    };

    fetchData();
  }, [refreshTrigger]);

  // Load AI recommendations
  const loadRecommendations = async () => {
    setLoadingRecs(true);
    try {
      const res = await fetch('/api/recommendations');
      if (res.ok) {
        const data = await res.json();
        setRecommendations(data.recommendations);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingRecs(false);
    }
  };

  useEffect(() => {
    if (profile) {
      loadRecommendations();
    }
  }, [profile?.gemini_api_key, refreshTrigger]);

  // Calculate streak dynamically based on task completion history
  useEffect(() => {
    if (tasks.length === 0 || !profile) {
      setStreak(0);
      return;
    }

    const virtualNow = new Date(Date.now() + profile.time_offset_ms);
    
    // Group tasks by date
    const tasksByDate: Record<string, Task[]> = {};
    tasks.forEach(t => {
      if (!t.scheduled_start) return;
      const dateStr = t.scheduled_start.split('T')[0];
      if (!tasksByDate[dateStr]) {
        tasksByDate[dateStr] = [];
      }
      tasksByDate[dateStr].push(t);
    });

    let currentStreak = 0;
    let checkDate = new Date(virtualNow);

    for (let i = 0; i < 30; i++) {
      const dateStr = checkDate.toISOString().split('T')[0];
      const dayTasks = tasksByDate[dateStr];

      if (dayTasks && dayTasks.length > 0) {
        const allDone = dayTasks.every(t => t.status === 'done');
        if (allDone) {
          currentStreak++;
        } else {
          const isToday = dateStr === virtualNow.toISOString().split('T')[0];
          if (!isToday) {
            break; 
          }
        }
      }
      checkDate.setDate(checkDate.getDate() - 1);
    }

    setStreak(currentStreak);
  }, [tasks, profile]);

  const handleUpdateTaskStatus = async (taskId: string, updates: Partial<Task>) => {
    try {
      const res = await fetch('/api/tasks', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'task',
          id: taskId,
          updates
        })
      });
      if (res.ok) {
        triggerRefresh();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleSubtask = async (subtaskId: string, currentStatus: string) => {
    try {
      const res = await fetch('/api/tasks', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'subtask',
          id: subtaskId,
          updates: { status: currentStatus === 'done' ? 'pending' : 'done' }
        })
      });
      if (res.ok) {
        triggerRefresh();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: settingsName,
          morning_time: settingsMorning,
          evening_time: settingsEvening,
          gemini_api_key: settingsKey
        })
      });
      if (res.ok) {
        alert('Settings updated successfully!');
        triggerRefresh();
      }
    } catch (err) {
      console.error(err);
      alert('Error updating settings.');
    }
  };

  const handleCreateFixedEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fixedTitle.trim() || !profile) return;

    const virtualNow = new Date(Date.now() + profile.time_offset_ms);
    const dateStr = virtualNow.toISOString().split('T')[0];

    const startIso = `${dateStr}T${fixedStart}:00`;
    const endIso = `${dateStr}T${fixedEnd}:00`;

    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: fixedTitle,
          category: fixedCategory,
          estimated_minutes: 60,
          scheduled_start: startIso,
          scheduled_end: endIso,
          source: 'calendar' 
        })
      });

      if (res.ok) {
        setFixedTitle('');
        triggerRefresh();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const renderMarkdown = (md: string) => {
    if (!md) return <p className="text-xs text-zinc-500">No recommendations loaded yet. Complete some check-ins to generate diagnostics.</p>;
    return md.split('\n').map((line, idx) => {
      if (line.startsWith('### ')) {
        return <h4 key={idx} className="text-sm font-bold text-white mt-4 mb-2">{line.replace('### ', '')}</h4>;
      }
      if (line.startsWith('#### ')) {
        return <h5 key={idx} className="text-xs font-bold text-violet-400 uppercase tracking-wider mt-3 mb-1.5">{line.replace('#### ', '')}</h5>;
      }
      if (line.startsWith('- **')) {
        const match = line.match(/- \*\*(.*?)\*\*:\s*(.*)/);
        if (match) {
          return (
            <div key={idx} className="text-xs text-zinc-300 ml-2 my-1 leading-relaxed">
              <span className="font-bold text-zinc-100">{match[1]}:</span> {match[2]}
            </div>
          );
        }
      }
      if (line.startsWith('- ')) {
        return <div key={idx} className="text-xs text-zinc-300 ml-2 my-1 leading-relaxed">• {line.replace('- ', '')}</div>;
      }
      if (line.trim() === '') return <div key={idx} className="h-2"></div>;
      return <p key={idx} className="text-xs text-zinc-400 leading-relaxed my-1">{line}</p>;
    });
  };

  if (!profile) {
    return (
      <div className="flex flex-col flex-1 items-center justify-center min-h-screen bg-zinc-950 text-zinc-400">
        <div className="animate-spin rounded-full border-4 border-violet-500/20 border-t-violet-500 w-10 h-10 mb-4"></div>
        <span className="text-xs font-semibold uppercase tracking-widest text-zinc-500">Engaging ledgers...</span>
      </div>
    );
  }

  const virtualNow = new Date(Date.now() + profile.time_offset_ms);
  const todayStr = virtualNow.toISOString().split('T')[0];
  const todaysTasks = tasks.filter(t => t.scheduled_start?.split('T')[0] === todayStr);

  return (
    <div className="flex flex-col flex-1 p-6 md:p-8 max-w-6xl w-full mx-auto gap-6 relative pb-20">
      
      {/* Background blur effects */}
      <div className="absolute top-0 left-1/4 w-[400px] h-[400px] bg-violet-600/5 rounded-full blur-[100px] pointer-events-none -z-10"></div>
      <div className="absolute bottom-10 right-1/4 w-[300px] h-[300px] bg-emerald-600/5 rounded-full blur-[80px] pointer-events-none -z-10"></div>

      {/* Simplified Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-900 pb-4 select-none">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xl">💾</span>
            <h1 className="text-xl font-black tracking-tight text-white uppercase">The Last-Minute Life Saver</h1>
          </div>
          <p className="text-[10px] text-zinc-500 mt-0.5">AI-orchestrated ritual commitments and auto-schedules</p>
        </div>

        {/* Minimal stats row */}
        <div className="flex items-center gap-3 text-[11px] font-bold text-zinc-400">
          <span className="flex items-center gap-1"><span className="text-orange-500">🔥</span> {streak} Day Streak</span>
          <span className="text-zinc-800">•</span>
          <span>💤 {profile.snooze_count_today}/1 Snoozes</span>
          <span className="text-zinc-800">•</span>
          {todaysTasks.length > 0 && (
            <span className="text-emerald-400">🎯 {todaysTasks.filter(t => t.status === 'done').length}/{todaysTasks.length} Completed</span>
          )}
        </div>
      </header>

      {/* Two-Column Simplified Layout Grid */}
      <main className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Timeline (Span 6) */}
        <section className="lg:col-span-6 flex flex-col gap-6">
          <div className="rounded-2xl glass-panel p-5">
            <VirtualCalendar
              tasks={tasks}
              morningTime={profile.morning_time}
              eveningTime={profile.evening_time}
              virtualNow={virtualNow}
              onUpdateTask={handleUpdateTaskStatus}
              onToggleSubtask={handleToggleSubtask}
            />
          </div>
        </section>

        {/* Right Column: Tabbed controls panel (Span 6) */}
        <section className="lg:col-span-6 flex flex-col gap-4">
          <div className="rounded-2xl glass-panel p-5 flex flex-col gap-5">
            
            {/* Tab Selector Headers */}
            <div className="flex border-b border-zinc-900 pb-1 gap-5">
              <button
                onClick={() => setActiveTab('ai')}
                className={`pb-2 text-[10px] font-extrabold uppercase tracking-widest border-b-2 cursor-pointer transition-colors ${
                  activeTab === 'ai' ? 'border-violet-500 text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'
                }`}
              >
                AI summary
              </button>
              <button
                onClick={() => setActiveTab('block')}
                className={`pb-2 text-[10px] font-extrabold uppercase tracking-widest border-b-2 cursor-pointer transition-colors ${
                  activeTab === 'block' ? 'border-violet-500 text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'
                }`}
              >
                Block Event
              </button>
              <button
                onClick={() => setActiveTab('settings')}
                className={`pb-2 text-[10px] font-extrabold uppercase tracking-widest border-b-2 cursor-pointer transition-colors ${
                  activeTab === 'settings' ? 'border-violet-500 text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'
                }`}
              >
                Habits & Settings
              </button>
            </div>

            {/* Tab 1 Content: AI summary & Analytics */}
            {activeTab === 'ai' && (
              <div className="flex flex-col gap-4">
                <div className="flex justify-between items-center">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">Weekly Advisor Insights</h3>
                  <button 
                    onClick={loadRecommendations}
                    disabled={loadingRecs}
                    className="text-[10px] text-violet-400 hover:text-violet-300 font-bold cursor-pointer"
                  >
                    {loadingRecs ? 'Analyzing...' : 'Refresh'}
                  </button>
                </div>
                <div className="max-h-[420px] overflow-y-auto pr-1">
                  {renderMarkdown(recommendations)}
                </div>
              </div>
            )}

            {/* Tab 2 Content: Fixed slot builder */}
            {activeTab === 'block' && (
              <div className="flex flex-col gap-4">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">Add Immovable Slot</h3>
                  <p className="text-[10px] text-zinc-500 mt-0.5">Immune to scheduling relocations (e.g. Lectures, shifts)</p>
                </div>

                <form onSubmit={handleCreateFixedEvent} className="flex flex-col gap-4 text-xs">
                  <div className="flex flex-col gap-1">
                    <label className="text-zinc-500 font-bold uppercase tracking-wider text-[9px]">Event Name</label>
                    <input
                      type="text"
                      placeholder="e.g. ML Lecture, Design Review"
                      value={fixedTitle}
                      onChange={(e) => setFixedTitle(e.target.value)}
                      className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-violet-500"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label className="text-zinc-500 font-bold uppercase tracking-wider text-[9px]">Category</label>
                      <select
                        value={fixedCategory}
                        onChange={(e) => setFixedCategory(e.target.value)}
                        className="bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-white focus:outline-none"
                      >
                        <option value="work">Work</option>
                        <option value="study">Study</option>
                        <option value="health">Health</option>
                        <option value="chores">Chores</option>
                        <option value="admin">Admin</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-zinc-500 font-bold uppercase tracking-wider text-[9px]">Start</label>
                      <input
                        type="time"
                        value={fixedStart}
                        onChange={(e) => setFixedStart(e.target.value)}
                        className="bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-white focus:outline-none focus:border-violet-500"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-zinc-500 font-bold uppercase tracking-wider text-[9px]">End</label>
                      <input
                        type="time"
                        value={fixedEnd}
                        onChange={(e) => setFixedEnd(e.target.value)}
                        className="bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-2 text-white focus:outline-none focus:border-violet-500"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={!fixedTitle.trim()}
                    className={`w-full py-2.5 font-bold rounded-lg transition-all text-xs cursor-pointer ${
                      fixedTitle.trim()
                        ? 'bg-violet-600 hover:bg-violet-700 text-white shadow-md'
                        : 'bg-zinc-850 text-zinc-600 border border-zinc-850 cursor-not-allowed'
                    }`}
                  >
                    Block Event
                  </button>
                </form>
              </div>
            )}

            {/* Tab 3 Content: Settings & Habit Metrics */}
            {activeTab === 'settings' && (
              <div className="flex flex-col gap-6">
                {/* Simplified Habit Metrics */}
                <div className="flex flex-col gap-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">Habit Scores</h3>
                  <div className="grid grid-cols-2 gap-3 text-[10px]">
                    {['work', 'study', 'health', 'finance', 'chores', 'admin', 'other'].map(cat => {
                      const scoreRow = categoryScores.find(s => s.category === cat);
                      const rate = scoreRow ? scoreRow.completion_rate : 1.0;
                      const isStruggling = rate < 0.6 && scoreRow && scoreRow.total_tasks > 1;

                      return (
                        <div key={cat} className="p-2.5 rounded-lg border border-zinc-900 bg-zinc-950/40 flex justify-between items-center">
                          <span className="font-bold text-zinc-400 uppercase tracking-wide">{cat}</span>
                          <span className={`font-bold ${isStruggling ? 'text-red-400' : 'text-emerald-400'}`}>
                            {Math.round(rate * 100)}%
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Settings Form */}
                <div className="border-t border-zinc-900 pt-4">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-400 mb-3">Settings</h3>
                  <form onSubmit={handleSaveSettings} className="flex flex-col gap-3.5 text-xs">
                    <div className="flex flex-col gap-1">
                      <label className="text-zinc-500 font-bold uppercase tracking-wider text-[9px]">User Name</label>
                      <input
                        type="text"
                        value={settingsName}
                        onChange={(e) => setSettingsName(e.target.value)}
                        className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-violet-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex flex-col gap-1">
                        <label className="text-zinc-500 font-bold uppercase tracking-wider text-[9px]">Morning ritual</label>
                        <input
                          type="time"
                          value={settingsMorning}
                          onChange={(e) => setSettingsMorning(e.target.value)}
                          className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-violet-500"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="text-zinc-500 font-bold uppercase tracking-wider text-[9px]">Evening confession</label>
                        <input
                          type="time"
                          value={settingsEvening}
                          onChange={(e) => setSettingsEvening(e.target.value)}
                          className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-violet-500"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between items-center">
                        <label className="text-zinc-500 font-bold uppercase tracking-wider text-[9px]">Gemini API Key</label>
                        {!profile.gemini_api_key && (
                          <span className="text-[8px] text-amber-500 font-bold uppercase tracking-wider">Mock Fallback Active</span>
                        )}
                      </div>
                      <input
                        type="password"
                        value={settingsKey}
                        onChange={(e) => setSettingsKey(e.target.value)}
                        placeholder={profile.gemini_api_key ? '••••••••••••••••' : 'Paste key...'}
                        className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-violet-500"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 font-bold text-white rounded-lg transition-colors cursor-pointer"
                    >
                      Save changes
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Morning Blocker overlay */}
      <MorningModal 
        userSettings={profile} 
        onSuccess={() => triggerRefresh()} 
        timeOffsetMs={profile.time_offset_ms} 
      />

      {/* Evening Blocker overlay */}
      <EveningModal 
        userSettings={profile} 
        onSuccess={(summary) => {
          alert(`Confession registered! AI Reconciler: ${summary}`);
          triggerRefresh();
        }} 
        timeOffsetMs={profile.time_offset_ms} 
      />

      {/* Nudge engine alerts */}
      <NudgeManager 
        tasks={tasks} 
        timeOffsetMs={profile.time_offset_ms} 
        onUpdateTask={handleUpdateTaskStatus} 
      />

      {/* Dev Time Shifts widget */}
      <TimeTravelWidget 
        currentOffsetMs={profile.time_offset_ms} 
        onOffsetChange={() => triggerRefresh()} 
      />
    </div>
  );
}
