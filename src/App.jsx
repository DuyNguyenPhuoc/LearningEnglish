import React, { useState, useEffect, useRef } from 'react';
import { Search, Sparkles, BookOpen, Trash2, Loader2, ListFilter, Volume2, Mic, MicOff, Menu, Network } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { fetchTokenDetails, parseTextToWords, CACHE_KEY } from './services/dictionary';
import { playWordAudio, stopWordAudio } from './services/audioPlayer';
import WordCard from './components/WordCard';
import LessonsView from './components/LessonsView';
import LessonModal from './components/LessonModal';
import IpaView from './components/IpaView';
import MindmapView from './components/MindmapView';
import lessonsData from './data/lessons.json';

function App() {
  const [inputText, setInputText] = useState('');
  const [results, setResults] = useState([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [activeTab, setActiveTab] = useState('vocabulary');
  const [playingIndex, setPlayingIndex] = useState(-1);
  const [playingAccent, setPlayingAccent] = useState(null); // 'uk' or 'us'
  const [isListening, setIsListening] = useState(false);
  const playingAccentRef = useRef(null);
  const stopTimeoutRef = useRef(null);

  // Lessons State
  const [lessons, setLessons] = useState(lessonsData);
  const [isLessonModalOpen, setIsLessonModalOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState(null);

  // IPA State
  const [selectedPhonemeSymbol, setSelectedPhonemeSymbol] = useState(null);

  // Cross-tab handlers
  const handleSearchWord = (word) => {
    setInputText(word);
    setActiveTab('vocabulary');
    // Wait for the tab to switch, then click the button so the latest inputText is analyzed
    setTimeout(() => {
      document.getElementById('analyze-btn')?.click();
    }, 100);
  };

  const handleSelectPhoneme = (symbol) => {
    setSelectedPhonemeSymbol(symbol);
    setActiveTab('ipa');
  };

  // Speech Recognition Logic
  const toggleListening = () => {
    if (isListening) {
      if (window._recognition) {
        try { window._recognition.stop(); } catch(e) {}
        window._recognition = null;
      }
      setIsListening(false);
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Trình duyệt của bạn không hỗ trợ nhận diện giọng nói. Vui lòng sử dụng Chrome hoặc Edge.");
      return;
    }

    // Stop any existing instance if present
    if (window._recognition) {
      try { window._recognition.stop(); } catch(e) {}
    }

    const recognition = new SpeechRecognition();
    window._recognition = recognition; // Prevent garbage collection
    
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => {
      setIsListening(false);
      window._recognition = null;
    };
    
    recognition.onresult = (event) => {
      const lastIdx = event.results.length - 1;
      const transcript = event.results[lastIdx][0].transcript;
      setInputText(prev => prev ? `${prev} ${transcript}` : transcript);
      // Auto-trigger analysis
      setTimeout(() => {
        document.getElementById('analyze-btn')?.click();
      }, 500);
    };

    recognition.onerror = (event) => {
      console.error("Speech Recognition Error:", event.error);
      setIsListening(false);
      
      if (event.error === 'network') {
        alert("Lỗi mạng (Network Error): Trình duyệt không thể kết nối tới máy chủ nhận diện giọng nói. Vui lòng kiểm tra kết nối internet hoặc thử lại sau.");
      } else if (event.error === 'not-allowed') {
        alert("Lỗi quyền truy cập: Vui lòng cho phép trình duyệt sử dụng Microphone.");
      }
    };

    try {
      recognition.start();
    } catch (err) {
      console.error("Failed to start recognition:", err);
      setIsListening(false);
    }
  };

  const startPlaybackAll = (accent) => {
    stopPlayback();
    playingAccentRef.current = accent;
    setPlayingAccent(accent);
    playNext(0, accent);
  };

  const stopPlayback = () => {
    if (stopTimeoutRef.current) {
      clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }
    playingAccentRef.current = null;
    stopWordAudio();
    setPlayingIndex(-1);
    setPlayingAccent(null);
  };

  // Sequential Playback Engine
  const playNext = async (index, accent) => {
    if (index >= results.length || playingAccentRef.current !== accent) {
      setPlayingIndex(-1);
      setPlayingAccent(null);
      playingAccentRef.current = null;
      return;
    }

    const item = results[index];
    if (!item || !item.word) {
      playNext(index + 1, accent);
      return;
    }

    setPlayingIndex(index);
    setPlayingAccent(accent);

    const audioUrl = item.phonetics?.[accent]?.audio;
    await playWordAudio({
      word: item.speakText?.[accent] || item.word,
      accent,
      audioUrl
    });

    if (playingAccentRef.current !== accent) return;

    stopTimeoutRef.current = setTimeout(() => {
      if (playingAccentRef.current === accent) {
        playNext(index + 1, accent);
      }
    }, 400);
  };

  // Load results from cache on mount
  useEffect(() => {
    const cached = localStorage.getItem(`ev-trainer-last-search-${CACHE_KEY}`);
    if (cached) {
      setResults(JSON.parse(cached));
    }
  }, []);

  // Lessons Handlers
  const isDev = import.meta.env.DEV;

  const handleSaveLesson = async (lessonData) => {
    try {
      let updatedLessons;
      if (editingLesson) {
        updatedLessons = lessons.map(l => l.id === lessonData.id ? lessonData : l);
      } else {
        updatedLessons = [lessonData, ...lessons];
      }
      setLessons(updatedLessons);
      setIsLessonModalOpen(false);
      setEditingLesson(null);

      // In dev mode, persist to local lessons.json file
      if (isDev) {
        const method = editingLesson ? 'PUT' : 'POST';
        const res = await fetch('/api/lessons', {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(lessonData)
        });
        if (!res.ok) {
          console.error('Failed to persist lesson to local file');
        }
      }
    } catch (err) {
      console.error('Save lesson error:', err);
    }
  };

  const handleDeleteLesson = async (id) => {
    if (window.confirm('Are you sure you want to delete this lesson?')) {
      const updatedLessons = lessons.filter(l => l.id !== id);
      setLessons(updatedLessons);

      // In dev mode, persist to local lessons.json file
      if (isDev) {
        try {
          const res = await fetch(`/api/lessons?id=${id}`, { method: 'DELETE' });
          if (!res.ok) {
            console.error('Failed to delete lesson from local file');
          }
        } catch (err) {
          console.error('Delete lesson error:', err);
        }
      }
    }
  };

  const handleStudyLesson = (lesson) => {
    setInputText(lesson.vocabulary);
    setActiveTab('vocabulary');
    setTimeout(() => {
      document.getElementById('analyze-btn')?.click();
    }, 100);
  };

  const handleAnalyze = async () => {
    if (!inputText.trim()) return;

    setIsAnalyzing(true);
    const words = parseTextToWords(inputText);
    
    // Process words in batches or sequence
    const wordDetails = [];
    for (const word of words) {
      const details = await fetchTokenDetails(word);
      wordDetails.push(details);
    }

    setResults(wordDetails);
    localStorage.setItem(`ev-trainer-last-search-${CACHE_KEY}`, JSON.stringify(wordDetails));
    setIsAnalyzing(false);
  };

  const clearAll = () => {
    setResults([]);
    setInputText('');
    localStorage.removeItem(`ev-trainer-last-search-${CACHE_KEY}`);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col pb-16 md:pb-0">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-6xl mx-auto px-3 sm:px-4 h-14 sm:h-20 flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="w-8 h-8 sm:w-10 sm:h-10 bg-primary-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-primary-200">
              <BookOpen size={20} />
            </div>
            <div>
              <h1 className="text-base sm:text-xl font-bold text-slate-900 tracking-tight">English Vocabulary Trainer</h1>
              <p className="text-[10px] sm:text-xs text-slate-500 font-medium hidden sm:block">Analyze & Master Pronunciations</p>
            </div>
          </div>
          
          <nav className="hidden md:flex items-center gap-6">
            <button 
              onClick={() => setActiveTab('vocabulary')}
              className={`text-sm font-semibold transition-colors ${activeTab === 'vocabulary' ? 'text-primary-600' : 'text-slate-500 hover:text-slate-800'}`}
            >
              Vocabulary Analyzer
            </button>
            <button 
              onClick={() => setActiveTab('ipa')}
              className={`text-sm font-semibold transition-colors ${activeTab === 'ipa' ? 'text-primary-600' : 'text-slate-500 hover:text-slate-800'}`}
            >
              44 IPA Chart
            </button>
            <button
              onClick={() => setActiveTab('mindmap')}
              className={`text-sm font-semibold transition-colors ${activeTab === 'mindmap' ? 'text-primary-600' : 'text-slate-500 hover:text-slate-800'}`}
            >
              Mindmap
            </button>
            <button
              onClick={() => setActiveTab('lessons')}
              className={`text-sm font-semibold transition-colors ${activeTab === 'lessons' ? 'text-primary-600' : 'text-slate-500 hover:text-slate-800'}`}
            >
              My Lessons
            </button>
            <div className="h-4 w-px bg-slate-200"></div>
            <a href="https://github.com" target="_blank" className="text-sm font-semibold text-slate-500 hover:text-slate-800 transition-colors">Documentation</a>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-6xl mx-auto w-full px-3 sm:px-4 py-4 sm:py-8">
        {activeTab === 'vocabulary' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* Left Column: Input */}
            <section className="lg:col-span-5 flex flex-col gap-6">
              <div className="glass-card p-4 sm:p-6 rounded-2xl sm:rounded-3xl sticky top-16 sm:top-28">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2 text-slate-800">
                    <Sparkles size={20} className="text-primary-500" />
                    <h2 className="font-bold">Input Text</h2>
                  </div>
                  <button 
                     onClick={clearAll}
                     className="text-xs font-semibold text-slate-400 hover:text-red-500 flex items-center gap-1 transition-colors"
                  >
                    <Trash2 size={14} />
                    Clear
                  </button>
                </div>

                <textarea 
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder="Paste English text, a list of words, or a sentence here..."
                  className="w-full h-40 sm:h-64 bg-slate-50/50 border border-slate-200 rounded-xl sm:rounded-2xl p-3 sm:p-4 text-sm sm:text-base text-slate-700 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-primary-500 transition-all resize-none mb-4"
                />

                <div className="flex gap-2 mb-4">
                  <button 
                    onClick={handleAnalyze}
                    id="analyze-btn"
                    disabled={isAnalyzing || !inputText.trim()}
                    className="btn-primary flex-1 flex items-center justify-center gap-2 group"
                  >
                    {isAnalyzing ? (
                      <Loader2 size={20} className="animate-spin" />
                    ) : (
                      <Search size={20} className="group-hover:scale-110 transition-transform" />
                    )}
                    {isAnalyzing ? 'Analyzing...' : 'Analyze Vocabulary'}
                  </button>

                  <button
                    onClick={toggleListening}
                    className={`p-4 rounded-2xl flex items-center justify-center transition-all ${
                      isListening 
                        ? 'bg-red-100 text-red-600 animate-pulse' 
                        : 'bg-primary-50 text-primary-600 hover:bg-primary-100'
                    }`}
                    title={isListening ? "Click to stop listening" : "Speak to analyze"}
                  >
                    {isListening ? <MicOff size={20} /> : <Mic size={20} />}
                  </button>
                </div>

                <div className="mt-4 sm:mt-6 flex gap-4 text-[10px] text-slate-400 font-bold uppercase tracking-widest border-t border-slate-100 pt-4 sm:pt-6">
                  <div className="flex items-center gap-1">
                    <div className="w-2 h-2 rounded-full bg-green-500"></div>
                    Automatic Parsing
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="w-2 h-2 rounded-full bg-blue-500"></div>
                    Audio Pronunciation
                  </div>
                </div>
              </div>
            </section>

            {/* Right Column: Results */}
            <section className="lg:col-span-7 flex flex-col gap-6">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-slate-800">
                  <ListFilter size={20} className="text-primary-500" />
                  <h2 className="font-bold text-sm sm:text-base">Analysis Results ({results.length})</h2>
                </div>
                
                {results.length > 0 && (
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      onClick={() => playingAccent === 'uk' ? stopPlayback() : startPlaybackAll('uk')}
                      className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                        playingAccent === 'uk' 
                          ? 'bg-red-50 text-red-600 hover:bg-red-100' 
                          : 'bg-primary-50 text-primary-600 hover:bg-primary-100'
                      }`}
                    >
                      <Volume2 size={16} className={playingAccent === 'uk' ? 'animate-pulse' : ''} />
                      {playingAccent === 'uk' ? 'Stop' : 'UK'}
                    </button>
                    
                    <button
                      onClick={() => playingAccent === 'us' ? stopPlayback() : startPlaybackAll('us')}
                      className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                        playingAccent === 'us' 
                          ? 'bg-red-50 text-red-600 hover:bg-red-100' 
                          : 'bg-indigo-50 text-indigo-600 hover:bg-indigo-100'
                      }`}
                    >
                      <Volume2 size={16} className={playingAccent === 'us' ? 'animate-pulse' : ''} />
                      {playingAccent === 'us' ? 'Stop' : 'US'}
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <AnimatePresence mode="popLayout">
                  {results.length > 0 ? (
                    results.map((item, idx) => (
                      <WordCard 
                        key={`${item.word}-${idx}`} 
                        item={item} 
                        isActive={playingIndex === idx}
                        onSelectPhoneme={handleSelectPhoneme}
                      />
                    ))
                  ) : (
                    <motion.div 
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="col-span-full h-80 flex flex-col items-center justify-center text-center opacity-40 grayscale"
                    >
                      <div className="w-24 h-24 bg-slate-200 rounded-full flex items-center justify-center mb-4">
                        <Search size={40} className="text-slate-400" />
                      </div>
                      <p className="text-slate-500 font-medium">No words analyzed yet.</p>
                      <p className="text-xs text-slate-400 max-w-xs mt-1">Start by pasting some text into the analyzer on the left.</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </section>

          </div>
        ) : activeTab === 'ipa' ? (
          <IpaView 
            selectedSymbol={selectedPhonemeSymbol} 
            onSelectSymbol={setSelectedPhonemeSymbol}
            onSearchWord={handleSearchWord}
            currentResults={results}
          />
        ) : activeTab === 'mindmap' ? (
          <MindmapView
            onSearchWord={handleSearchWord}
            onSelectPhoneme={handleSelectPhoneme}
          />
        ) : (
          <LessonsView 
            lessons={lessons}
            onAdd={() => {
              setEditingLesson(null);
              setIsLessonModalOpen(true);
            }}
            onEdit={(lesson) => {
              setEditingLesson(lesson);
              setIsLessonModalOpen(true);
            }}
            onDelete={handleDeleteLesson}
            onStudy={handleStudyLesson}
          />
        )}
      </main>

      <LessonModal 
        isOpen={isLessonModalOpen}
        onClose={() => setIsLessonModalOpen(false)}
        onSave={handleSaveLesson}
        editingLesson={editingLesson}
      />

      {/* Footer - hidden on mobile since we have bottom nav */}
      <footer className="mt-auto py-6 sm:py-8 border-t border-slate-200 bg-white hidden md:block">
        <div className="max-w-6xl mx-auto px-4 flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-sm text-slate-400">© 2026 English Vocabulary Trainer. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <a href="#" className="text-xs font-bold text-slate-400 hover:text-primary-600 transition-colors uppercase tracking-widest">Privacy</a>
            <a href="#" className="text-xs font-bold text-slate-400 hover:text-primary-600 transition-colors uppercase tracking-widest">Terms</a>
            <a href="#" className="text-xs font-bold text-slate-400 hover:text-primary-600 transition-colors uppercase tracking-widest">Help</a>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/90 backdrop-blur-lg border-t border-slate-200 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]">
        <div className="flex items-center justify-around h-14">
          <button
            onClick={() => setActiveTab('vocabulary')}
            className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full transition-colors ${
              activeTab === 'vocabulary' ? 'text-primary-600' : 'text-slate-400'
            }`}
          >
            <Search size={20} />
            <span className="text-[10px] font-bold">Vocabulary</span>
          </button>
          <button
            onClick={() => setActiveTab('ipa')}
            className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full transition-colors ${
              activeTab === 'ipa' ? 'text-primary-600' : 'text-slate-400'
            }`}
          >
            <Volume2 size={20} />
            <span className="text-[10px] font-bold">IPA</span>
          </button>
          <button
            onClick={() => setActiveTab('mindmap')}
            className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full transition-colors ${
              activeTab === 'mindmap' ? 'text-primary-600' : 'text-slate-400'
            }`}
          >
            <Network size={20} />
            <span className="text-[10px] font-bold">Mindmap</span>
          </button>
          <button
            onClick={() => setActiveTab('lessons')}
            className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full transition-colors ${
              activeTab === 'lessons' ? 'text-primary-600' : 'text-slate-400'
            }`}
          >
            <BookOpen size={20} />
            <span className="text-[10px] font-bold">Lessons</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

export default App;
