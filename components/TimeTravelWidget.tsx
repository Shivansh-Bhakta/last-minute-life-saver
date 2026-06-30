'use client';

import React, { useState, useEffect } from 'react';

interface TimeTravelWidgetProps {
  currentOffsetMs: number;
  onOffsetChange: (newOffsetMs: number) => void;
}

export default function TimeTravelWidget({ currentOffsetMs, onOffsetChange }: TimeTravelWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [virtualTimeStr, setVirtualTimeStr] = useState('');

  // Update time display every second based on offset
  useEffect(() => {
    const updateTime = () => {
      const vTime = new Date(Date.now() + currentOffsetMs);
      const str = vTime.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
      setVirtualTimeStr(str);
    };

    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, [currentOffsetMs]);

  const setPresetTime = async (hours: number, minutes: number) => {
    const now = new Date();
    const target = new Date(now);
    target.setHours(hours, minutes, 0, 0);
    
    // Offset is difference between target time and current real time
    const newOffset = target.getTime() - now.getTime();
    
    await saveOffset(newOffset);
  };

  const adjustOffset = async (hoursToAdd: number) => {
    const newOffset = currentOffsetMs + hoursToAdd * 60 * 60 * 1000;
    await saveOffset(newOffset);
  };

  const resetToRealTime = async () => {
    await saveOffset(0);
  };

  const saveOffset = async (offset: number) => {
    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ time_offset_ms: offset })
      });
      if (res.ok) {
        onOffsetChange(offset);
      }
    } catch (err) {
      console.error('Failed to save offset:', err);
    }
  };

  return (
    <div className="fixed bottom-4 left-4 z-40 select-none">
      {/* Floating Toggle Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white transition-all cursor-pointer shadow-lg"
      >
        <span className="text-lg">⏳</span>
        <span className="text-xs font-bold uppercase tracking-wider">Dev Time Travel</span>
      </button>

      {/* Control Panel Modal */}
      {isOpen && (
        <div className="absolute bottom-12 left-0 w-80 rounded-2xl glass-panel border-zinc-800 p-5 shadow-2xl flex flex-col gap-4 animate-fade-in">
          <div className="flex justify-between items-start border-b border-zinc-800 pb-2">
            <div>
              <span className="text-[10px] uppercase font-extrabold tracking-widest text-violet-400">Time Shift Cockpit</span>
              <h4 className="text-sm font-black text-white mt-0.5">Adjust Virtual Clock</h4>
            </div>
            <button 
              onClick={() => setIsOpen(false)}
              className="text-zinc-500 hover:text-zinc-300 font-semibold text-xs"
            >
              ✕
            </button>
          </div>

          {/* Time Display */}
          <div className="bg-zinc-950/60 rounded-xl p-3 border border-zinc-900 text-center flex flex-col gap-1">
            <span className="text-[9px] uppercase font-extrabold tracking-widest text-zinc-500">Virtual Time</span>
            <span className="text-sm font-bold text-violet-400 font-mono tracking-tight">{virtualTimeStr}</span>
            {currentOffsetMs !== 0 && (
              <span className="text-[9px] font-bold text-amber-500">
                Offset active: {Math.round(currentOffsetMs / 60000)} mins
              </span>
            )}
          </div>

          {/* Preset Buttons */}
          <div className="flex flex-col gap-2">
            <span className="text-[9px] uppercase font-extrabold tracking-widest text-zinc-500">Daytime presets</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setPresetTime(8, 5)} // 8:05 AM
                className="px-2 py-1.5 text-[10px] font-bold text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 rounded-lg cursor-pointer transition-colors"
              >
                🌅 Morning Gate (08:05 AM)
              </button>
              <button
                onClick={() => setPresetTime(14, 0)} // 2:00 PM
                className="px-2 py-1.5 text-[10px] font-bold text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 rounded-lg cursor-pointer transition-colors"
              >
                ☀️ Mid-Day block (02:00 PM)
              </button>
              <button
                onClick={() => setPresetTime(20, 5)} // 8:05 PM
                className="px-2 py-1.5 text-[10px] font-bold text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 rounded-lg cursor-pointer transition-colors"
              >
                🌌 Evening Gate (08:05 PM)
              </button>
              <button
                onClick={() => setPresetTime(23, 30)} // 11:30 PM
                className="px-2 py-1.5 text-[10px] font-bold text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 rounded-lg cursor-pointer transition-colors"
              >
                💤 Late Night (11:30 PM)
              </button>
            </div>
          </div>

          {/* Manual Increments */}
          <div className="flex flex-col gap-2">
            <span className="text-[9px] uppercase font-extrabold tracking-widest text-zinc-500">Incremental shifts</span>
            <div className="grid grid-cols-3 gap-1">
              <button
                onClick={() => adjustOffset(1)}
                className="px-1.5 py-1 text-[9px] font-bold text-zinc-300 bg-zinc-900 border border-zinc-850 hover:bg-zinc-800 rounded-lg cursor-pointer"
              >
                +1 Hour
              </button>
              <button
                onClick={() => adjustOffset(12)}
                className="px-1.5 py-1 text-[9px] font-bold text-zinc-300 bg-zinc-900 border border-zinc-850 hover:bg-zinc-800 rounded-lg cursor-pointer"
              >
                +12 Hours
              </button>
              <button
                onClick={() => adjustOffset(24)}
                className="px-1.5 py-1 text-[9px] font-bold text-zinc-300 bg-zinc-900 border border-zinc-850 hover:bg-zinc-800 rounded-lg cursor-pointer"
              >
                +24 Hours
              </button>
            </div>
          </div>

          {/* Reset Button */}
          <button
            onClick={resetToRealTime}
            className="w-full py-1.5 bg-violet-600/20 hover:bg-violet-600 text-violet-400 hover:text-white border border-violet-500/30 font-bold text-[10px] uppercase tracking-wider rounded-lg transition-colors cursor-pointer"
          >
            Reset to real-world time
          </button>
        </div>
      )}
    </div>
  );
}
