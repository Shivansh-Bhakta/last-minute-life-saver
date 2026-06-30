'use client';

import React, { useState, useEffect, useRef } from 'react';

interface SpeechInputProps {
  onTranscript: (text: string) => void;
  placeholder?: string;
  className?: string;
}

export default function SpeechInput({ onTranscript, placeholder = 'Click to speak...', className = '' }: SpeechInputProps) {
  const [isListening, setIsListening] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    // Check for browser support
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setErrorMsg('Web Speech API is not supported in this browser. Please use Chrome.');
      return;
    }

    const rec = new SpeechRecognition();
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = 'en-US';

    rec.onstart = () => {
      setIsListening(true);
      setErrorMsg(null);
    };

    rec.onend = () => {
      setIsListening(false);
    };

    rec.onerror = (event: any) => {
      console.error('Speech recognition error:', event.error);
      setIsListening(false);
      if (event.error === 'not-allowed') {
        setErrorMsg('Microphone permission blocked.');
      } else if (event.error === 'no-speech') {
        setErrorMsg('No speech detected.');
      } else {
        setErrorMsg('Error capturing speech.');
      }
    };

    rec.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      if (transcript) {
        onTranscript(transcript);
      }
    };

    recognitionRef.current = rec;
  }, [onTranscript]);

  const toggleListening = () => {
    if (!recognitionRef.current) return;

    if (isListening) {
      recognitionRef.current.stop();
    } else {
      try {
        recognitionRef.current.start();
      } catch (err) {
        console.error('Start recognition error:', err);
      }
    }
  };

  return (
    <div className={`flex flex-col items-center justify-center gap-2 ${className}`}>
      <button
        type="button"
        onClick={toggleListening}
        className={`relative flex items-center justify-center w-14 h-14 rounded-full border cursor-pointer transition-all duration-300 focus:outline-none ${
          isListening
            ? 'bg-red-500/20 border-red-500 text-red-500 shadow-[0_0_15px_rgba(239,68,68,0.5)]'
            : 'bg-zinc-800/80 border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:border-violet-500/50 hover:bg-zinc-800'
        }`}
        title={isListening ? 'Stop Listening' : 'Speak'}
      >
        {isListening && (
          <>
            <span className="absolute inset-0 rounded-full border border-red-500/50 voice-wave" style={{ animationDelay: '0s' }}></span>
            <span className="absolute inset-0 rounded-full border border-red-500/30 voice-wave" style={{ animationDelay: '0.4s' }}></span>
            <span className="absolute inset-0 rounded-full border border-red-500/10 voice-wave" style={{ animationDelay: '0.8s' }}></span>
          </>
        )}
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6 z-10">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" />
        </svg>
      </button>

      <span className="text-xs text-zinc-500 font-medium">
        {isListening ? 'Listening... speak now' : errorMsg ? errorMsg : placeholder}
      </span>
    </div>
  );
}
