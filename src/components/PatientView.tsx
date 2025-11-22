import React, { useState, useRef, useEffect } from 'react';
import { ScanResult, Task, ViewMode, Contact, HobbyEntry, UserProfile } from '../types';
import BigButton from './BigButton';
import * as GeminiService from '../services/geminiService';
import * as StorageService from '../services/storage';

interface PatientViewProps {
  tasks: Task[];
  contacts: Contact[];
  userProfile: UserProfile;
  onTaskComplete: (taskId: string) => void;
  onLogActivity: (type: string, details: string, image?: string) => void;
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  onExit: () => void;
}

// Helper to convert file to base64
const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const result = reader.result as string;
      // Remove data URL prefix for API
      const base64 = result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = error => reject(error);
  });
};

// Helper to decode raw PCM data (16-bit integer, 24kHz) from Gemini
const decodePCM = (buffer: ArrayBuffer, ctx: AudioContext): AudioBuffer => {
  const pcmData = new Int16Array(buffer);
  const channels = 1;
  const sampleRate = 24000; // Gemini TTS default
  const frameCount = pcmData.length;
  
  const audioBuffer = ctx.createBuffer(channels, frameCount, sampleRate);
  const channelData = audioBuffer.getChannelData(0);
  
  for (let i = 0; i < frameCount; i++) {
    // Normalize 16-bit integer to float range [-1.0, 1.0]
    channelData[i] = pcmData[i] / 32768.0;
  }
  
  return audioBuffer;
};

export const PatientView: React.FC<PatientViewProps> = ({ 
  tasks, 
  contacts,
  userProfile,
  onTaskComplete, 
  onLogActivity,
  viewMode,
  setViewMode,
  onExit
}) => {
  // State
  const [currentTask, setCurrentTask] = useState<Task | null>(null);
  const [nextTask, setNextTask] = useState<Task | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [objectDescription, setObjectDescription] = useState<string | null>(null);
  const [personDescription, setPersonDescription] = useState<string | null>(null);
  const [hobbyEntries, setHobbyEntries] = useState<HobbyEntry[]>([]);
  
  // Audio State
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1.0);

  // Inputs
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Find active tasks
    const active = tasks.filter(t => !t.completed);
    setCurrentTask(active[0] || null);
    setNextTask(active[1] || null);
  }, [tasks]);

  useEffect(() => {
    if (viewMode === ViewMode.PATIENT_HOBBIES) {
      setHobbyEntries(StorageService.getHobbyHistory());
    }
  }, [viewMode]);

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>, type: 'DOC' | 'OBJ' | 'FACE' | 'HOBBY') => {
    const file = event.target.files?.[0];
    if (!file) return;

    // IMPORTANT: Initialize/Resume Audio Context immediately on user interaction
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    if (audioContextRef.current.state === 'suspended') {
       await audioContextRef.current.resume().catch(e => console.warn("Audio resume failed:", e));
    }

    setLoading(true);
    setScanResult(null);
    setObjectDescription(null);
    setPersonDescription(null);
    stopAudio();

    try {
      const base64 = await fileToBase64(file);
      
      if (type === 'DOC') {
        // Context string from contacts for the document scanner
        const contextStr = contacts.map(c => `${c.name} (${c.relation})`).join(', ');
        const result = await GeminiService.analyzeDocument(base64, file.type, contextStr);
        setScanResult(result);
        onLogActivity('SCAN_PROCESSED', `Scanned ${result.docType}`, base64);
        setTimeout(() => speak(`This is a ${result.docType} from ${result.sender}. ${result.actionRequired}`), 100);
      } else if (type === 'OBJ') {
        const desc = await GeminiService.identifyObject(base64);
        setObjectDescription(desc);
        onLogActivity('OBJECT_IDENTIFIED', `Identified: ${desc.substring(0, 30)}`, base64);
        setTimeout(() => speak(desc), 100);
      } else if (type === 'FACE') {
        const desc = await GeminiService.recognizePerson(base64, contacts);
        setPersonDescription(desc);
        onLogActivity('FACE_RECOGNIZED', `Recognized: ${desc}`, base64);
        setTimeout(() => speak(desc), 100);
      } else if (type === 'HOBBY') {
        const result = await GeminiService.analyzeHobbyProgress(base64);
        StorageService.saveHobbyEntry(result.category, result.description, base64);
        setHobbyEntries(StorageService.getHobbyHistory()); // Reload list
        onLogActivity('HOBBY_UPDATED', `Updated ${result.category}`, base64);
        setTimeout(() => speak(result.description), 100);
      }
    } catch (err) {
      console.error("Processing error:", err);
      alert("Sorry, I couldn't read that clearly. Please try again.");
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // TTS Logic
  const playAudioBuffer = async (buffer: ArrayBuffer) => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    
    const ctx = audioContextRef.current;
    
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    try {
      const audioBuffer = decodePCM(buffer, ctx);
      
      if (audioSourceRef.current) {
        audioSourceRef.current.stop();
      }

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.playbackRate.value = playbackRate;
      source.connect(ctx.destination);
      source.onended = () => setIsPlaying(false);
      
      audioSourceRef.current = source;
      source.start(0);
      setIsPlaying(true);
    } catch (e) {
      console.error("Audio playback error:", e);
    }
  };

  const speak = async (text: string) => {
    try {
      const buffer = await GeminiService.generateSpeech(text);
      if (buffer) {
        playAudioBuffer(buffer);
      } else {
        console.warn("No audio buffer returned from service");
      }
    } catch (e) {
      console.error("Speak error:", e);
    }
  };

  const stopAudio = () => {
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.stop();
      } catch (e) {
        // Ignore errors if already stopped
      }
      setIsPlaying(false);
    }
  };

  const repeatLast = () => {
    if (audioSourceRef.current && audioSourceRef.current.buffer && audioContextRef.current) {
       const ctx = audioContextRef.current;
       const oldBuffer = audioSourceRef.current.buffer;
       
       // Stop current if playing
       try { audioSourceRef.current.stop(); } catch(e) {}

       const source = ctx.createBufferSource();
       source.buffer = oldBuffer;
       source.playbackRate.value = 0.75; // Force slower for repeat
       setPlaybackRate(0.75);
       source.connect(ctx.destination);
       source.onended = () => setIsPlaying(false);
       
       audioSourceRef.current = source;
       source.start(0);
       setIsPlaying(true);
    }
  };

  // -- RENDER HELPERS --

  const renderHome = () => (
    <div className="flex flex-col h-full space-y-6 p-4">
      <div className="bg-slate-800 p-6 rounded-3xl border-l-8 border-access-highlight shadow-xl">
        <h2 className="text-access-light text-2xl mb-2 opacity-80">Current Task</h2>
        {currentTask ? (
          <>
            <p className="text-white text-4xl font-bold mb-6 leading-tight">{currentTask.text}</p>
            <p className="text-access-highlight text-2xl font-mono mb-8">{currentTask.time}</p>
            <BigButton 
              label="I did this" 
              primary 
              fullWidth 
              onClick={() => {
                onTaskComplete(currentTask.id);
                onLogActivity('TASK_COMPLETE', `Completed: ${currentTask.text}`);
              }} 
              icon={<span>✓</span>}
            />
          </>
        ) : (
          <p className="text-white text-3xl font-bold">You are all done for now!</p>
        )}
      </div>

      {nextTask && (
        <div className="bg-slate-800/50 p-5 rounded-2xl border-l-4 border-slate-500">
          <h3 className="text-access-light text-lg uppercase tracking-widest mb-1">Coming Up Next</h3>
          <p className="text-white text-2xl font-semibold">{nextTask.text}</p>
          <p className="text-slate-300 text-xl">{nextTask.time}</p>
        </div>
      )}
    </div>
  );

  const renderScanner = () => (
    <div className="flex flex-col h-full p-4 space-y-4">
      <h2 className="text-3xl font-bold text-access-light text-center mb-4">Document Reader</h2>
      
      {!scanResult && !loading && (
        <div className="flex-1 flex flex-col justify-center items-center space-y-6 bg-slate-800 rounded-3xl p-6">
          <p className="text-center text-2xl mb-4">Scan your mail or upload a file.</p>
          <label className="w-full">
            <div className="bg-access-highlight text-black text-3xl font-bold p-8 rounded-2xl text-center shadow-lg flex items-center justify-center gap-4 cursor-pointer active:scale-95 transition">
              <span>📷</span> Scan / Upload
            </div>
            <input 
              type="file" 
              accept="image/*,application/pdf" 
              className="hidden"
              ref={fileInputRef}
              onChange={(e) => handleImageUpload(e, 'DOC')}
            />
          </label>
        </div>
      )}

      {loading && (
        <div className="flex-1 flex flex-col justify-center items-center">
          <div className="animate-spin text-6xl mb-4">⏳</div>
          <p className="text-2xl animate-pulse">Reading document...</p>
        </div>
      )}

      {scanResult && (
        <div className="flex-1 bg-access-light text-slate-900 rounded-3xl p-6 flex flex-col overflow-y-auto">
          <div className="mb-6 border-b-2 border-slate-300 pb-4">
            <span className="text-slate-600 text-lg uppercase font-bold tracking-wider">What is this?</span>
            <p className="text-4xl font-extrabold mt-1 text-slate-900">{scanResult.docType}</p>
          </div>
          
          <div className="mb-6 border-b-2 border-slate-300 pb-4">
            <span className="text-slate-600 text-lg uppercase font-bold tracking-wider">Who sent it?</span>
            <p className="text-3xl font-bold mt-1 text-slate-800">{scanResult.sender}</p>
            {scanResult.contextNote && (
              <div className="mt-2 bg-blue-100 p-3 rounded-xl border-l-4 border-blue-500 flex gap-3 items-start">
                <span className="text-2xl">ℹ️</span>
                <p className="text-lg font-medium leading-snug">{scanResult.contextNote}</p>
              </div>
            )}
          </div>

          <div className="mb-4 bg-yellow-100 p-4 rounded-2xl border-2 border-yellow-400">
             <span className="text-amber-800 text-lg uppercase font-bold tracking-wider">Bottom Line</span>
             <p className="text-3xl font-bold mt-2 leading-snug">{scanResult.actionRequired}</p>
          </div>
        </div>
      )}
    </div>
  );

  const renderObject = () => (
    <div className="flex flex-col h-full p-4 space-y-4">
       <h2 className="text-3xl font-bold text-access-light text-center mb-4">What is this?</h2>
       
       {!objectDescription && !loading && (
        <div className="flex-1 flex flex-col justify-center items-center space-y-6 bg-slate-800 rounded-3xl p-6">
          <p className="text-center text-2xl mb-4">Point camera at an object.</p>
          <label className="w-full">
            <div className="bg-access-info text-white text-3xl font-bold p-8 rounded-2xl text-center shadow-lg flex items-center justify-center gap-4 cursor-pointer active:scale-95 transition">
              <span>🔍</span> Identify Object
            </div>
            <input 
              type="file" 
              accept="image/*" 
              capture="environment"
              className="hidden"
              ref={fileInputRef}
              onChange={(e) => handleImageUpload(e, 'OBJ')}
            />
          </label>
        </div>
      )}

      {loading && (
        <div className="flex-1 flex flex-col justify-center items-center">
           <div className="animate-spin text-6xl mb-4">🤔</div>
           <p className="text-2xl animate-pulse">Looking closely...</p>
        </div>
      )}

      {objectDescription && (
        <div className="flex-1 bg-access-light text-slate-900 rounded-3xl p-8 flex flex-col justify-center items-center text-center">
          <div className="text-6xl mb-6">💡</div>
          <p className="text-3xl font-medium leading-normal">{objectDescription}</p>
        </div>
      )}
    </div>
  );

  const renderFace = () => (
    <div className="flex flex-col h-full p-4 space-y-4">
       <h2 className="text-3xl font-bold text-access-light text-center mb-4">Who is this?</h2>
       
       {!personDescription && !loading && (
        <div className="flex-1 flex flex-col justify-center items-center space-y-6 bg-slate-800 rounded-3xl p-6">
          <p className="text-center text-2xl mb-4">Take a photo of a friend or family member.</p>
          <label className="w-full">
            <div className="bg-purple-600 text-white text-3xl font-bold p-8 rounded-2xl text-center shadow-lg flex items-center justify-center gap-4 cursor-pointer active:scale-95 transition border-2 border-purple-400">
              <span>👤</span> Recognize Person
            </div>
            <input 
              type="file" 
              accept="image/*" 
              capture="user"
              className="hidden"
              ref={fileInputRef}
              onChange={(e) => handleImageUpload(e, 'FACE')}
            />
          </label>
        </div>
      )}

      {loading && (
        <div className="flex-1 flex flex-col justify-center items-center">
           <div className="animate-spin text-6xl mb-4">🤔</div>
           <p className="text-2xl animate-pulse">Checking my memory...</p>
        </div>
      )}

      {personDescription && (
        <div className="flex-1 bg-access-light text-slate-900 rounded-3xl p-8 flex flex-col justify-center items-center text-center">
          <div className="text-6xl mb-6">👋</div>
          <p className="text-3xl font-medium leading-normal">{personDescription}</p>
        </div>
      )}
    </div>
  );

  const renderHobbies = () => {
    // Grouping Logic
    const groups: Record<string, HobbyEntry[]> = {};
    hobbyEntries.forEach(entry => {
      // Clean up category string for better grouping (Title Case)
      let cat = entry.category || 'General';
      cat = cat.charAt(0).toUpperCase() + cat.slice(1);
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(entry);
    });

    // Sort categories by most recent activity
    const sortedCategories = Object.keys(groups).sort((a, b) => {
      const latestA = groups[a]?.[0]?.timestamp || 0;
      const latestB = groups[b]?.[0]?.timestamp || 0;
      return latestB - latestA;
    });

    return (
      <div className="flex flex-col h-full p-4 space-y-4 overflow-hidden">
        <h2 className="text-3xl font-bold text-access-light text-center mb-2">My Hobbies</h2>
        
        {/* Add New Section */}
        <div className="bg-slate-800 p-4 rounded-2xl shrink-0 shadow-lg border border-slate-600">
           <label className="w-full block">
              {loading ? (
                 <div className="bg-pink-900/50 text-white text-xl font-bold p-4 rounded-xl text-center flex items-center justify-center gap-3 animate-pulse border-2 border-pink-700">
                   <span>⏳</span> Saving Progress...
                 </div>
              ) : (
                <div className="bg-pink-700 text-white text-xl font-bold p-4 rounded-xl text-center shadow-md flex items-center justify-center gap-3 cursor-pointer active:scale-95 transition border-2 border-pink-500 hover:bg-pink-600">
                  <span>📸</span> Add New Photo
                </div>
              )}
              <input 
                type="file" 
                accept="image/*" 
                className="hidden"
                ref={fileInputRef}
                onChange={(e) => handleImageUpload(e, 'HOBBY')}
              />
            </label>
        </div>

        {/* Grouped List */}
        <div className="flex-1 overflow-y-auto space-y-8 pb-4 pr-1">
          {hobbyEntries.length === 0 ? (
            <div className="text-center mt-10 opacity-60">
               <span className="text-6xl block mb-4">🎨</span>
               <p className="text-slate-300 text-xl">Take a photo of what you are making!</p>
            </div>
          ) : (
            sortedCategories.map(category => (
              <div key={category} className="bg-slate-800/40 rounded-3xl p-4 border border-slate-700/50">
                <h3 className="text-2xl font-bold text-pink-300 mb-4 px-2 border-b border-slate-600 pb-2 flex items-center gap-2 sticky top-0 bg-slate-800/90 py-2 rounded-lg backdrop-blur-sm z-10">
                  <span>📌</span> {category}
                </h3>
                <div className="space-y-4">
                  {groups[category].map(entry => (
                    <div key={entry.id} className="bg-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-4 shadow-md border border-slate-600">
                      <div className="relative shrink-0">
                         <img 
                            src={`data:image/jpeg;base64,${entry.imageBase64}`} 
                            alt={category} 
                            className="w-full sm:w-32 sm:h-32 object-cover rounded-xl bg-slate-900 border border-slate-500"
                          />
                      </div>
                      
                      <div className="flex-1 flex flex-col justify-center">
                        <span className="text-slate-400 text-xs font-mono uppercase tracking-widest mb-1">
                          {new Date(entry.timestamp).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}
                        </span>
                        <p className="text-white text-lg font-medium leading-relaxed">"{entry.description}"</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  };

  const renderAbout = () => (
    <div className="flex flex-col h-full p-4 space-y-4 overflow-y-auto">
      <h2 className="text-3xl font-bold text-access-light text-center mb-2">My Information</h2>
      
      <div className="bg-slate-800 p-6 rounded-3xl border-2 border-slate-600 text-center">
         <div className="w-32 h-32 bg-slate-600 rounded-full mx-auto mb-4 flex items-center justify-center text-6xl border-4 border-slate-500">👤</div>
         <p className="text-slate-400 text-xl uppercase tracking-widest mb-2">My Name is</p>
         <p className="text-4xl font-bold text-white">{userProfile.name}</p>
      </div>

      {/* Medical Alert */}
      <div className="bg-red-900/40 p-6 rounded-3xl border-4 border-red-600 shadow-lg">
         <h3 className="text-red-400 text-2xl font-bold mb-4 flex items-center gap-3">
            <span className="text-3xl">⚠️</span> Medical Alert
         </h3>
         <ul className="space-y-3">
           {userProfile.medicalInfo.map(info => (
             <li key={info} className="text-white text-2xl font-medium flex gap-3 items-start">
               <span className="text-red-400 mt-1">•</span> {info}
             </li>
           ))}
         </ul>
      </div>

      <div className="bg-slate-800 p-6 rounded-3xl border-l-8 border-green-500 shadow-lg">
         <p className="text-slate-400 text-lg uppercase font-bold mb-2">Emergency Contact</p>
         <p className="text-3xl font-bold text-white mb-1">{userProfile.emergencyContact.name}</p>
         <p className="text-xl text-slate-300 mb-6">{userProfile.emergencyContact.relation}</p>
         
         <a href={`tel:${userProfile.emergencyContact.phone}`} className="block bg-green-600 text-white text-2xl font-bold text-center py-5 rounded-xl shadow-xl active:scale-95 transition border-2 border-green-400">
            📞 Call {userProfile.emergencyContact.phone}
         </a>
      </div>

      <div className="bg-slate-800 p-6 rounded-3xl border-2 border-slate-600">
         <p className="text-slate-400 text-lg uppercase font-bold mb-2">I Live At</p>
         <p className="text-2xl font-medium text-white leading-snug">{userProfile.address}</p>
      </div>
    </div>
  );

  // -- AUDIO CONTROLS OVERLAY --
  const renderAudioControls = () => {
    if (!isPlaying && !scanResult && !objectDescription && !personDescription) return null;
    // Hobbies/About don't necessarily need the persistent audio control unless actively playing
    if (!isPlaying && (viewMode === ViewMode.PATIENT_HOBBIES || viewMode === ViewMode.PATIENT_ABOUT)) return null; 
    if (!scanResult && !objectDescription && !personDescription && viewMode !== ViewMode.PATIENT_HOBBIES && viewMode !== ViewMode.PATIENT_ABOUT) return null;

    return (
      <div className="fixed bottom-24 left-4 right-4 bg-slate-900 border-2 border-slate-600 p-4 rounded-2xl shadow-2xl flex justify-between items-center z-50">
         <BigButton 
           label="Slower" 
           onClick={() => {
             setPlaybackRate(0.7);
             if(audioSourceRef.current) audioSourceRef.current.playbackRate.value = 0.7;
           }} 
           icon={<span>🐌</span>}
         />
         <BigButton 
           label="Repeat" 
           onClick={repeatLast} 
           icon={<span>🔄</span>}
           primary
         />
         <BigButton 
           label={isPlaying ? "Stop" : "Play"} 
           onClick={() => isPlaying ? stopAudio() : repeatLast()} 
           icon={<span>{isPlaying ? '⏹️' : '▶️'}</span>}
         />
      </div>
    );
  }

  // -- MAIN RENDER --
  return (
    <div className="h-screen flex flex-col bg-access-dark relative">
      {/* Header */}
      <div className="flex-none h-16 bg-slate-800 border-b border-slate-700 flex items-center justify-between px-4 z-30">
        <span className="text-slate-400 font-bold text-lg hidden sm:inline">Clarify Companion</span>
        <span className="text-slate-400 font-bold text-lg sm:hidden">Clarify</span>
        
        <div className="flex gap-3">
          <button 
            onClick={() => setViewMode(ViewMode.PATIENT_ABOUT)} 
            className="px-3 py-2 bg-red-900/50 text-red-300 rounded-lg font-bold text-sm border border-red-700 active:scale-95 transition flex items-center gap-2"
          >
            <span>🆘</span> Info
          </button>
          <button 
            onClick={onExit} 
            className="px-4 py-2 bg-slate-700 rounded-lg text-slate-200 font-bold text-sm border border-slate-600 active:scale-95 transition"
          >
            🏠 Home
          </button>
        </div>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto pb-24">
        {viewMode === ViewMode.PATIENT_HOME && renderHome()}
        {viewMode === ViewMode.PATIENT_SCANNER && renderScanner()}
        {viewMode === ViewMode.PATIENT_OBJECT && renderObject()}
        {viewMode === ViewMode.PATIENT_FACE && renderFace()}
        {viewMode === ViewMode.PATIENT_HOBBIES && renderHobbies()}
        {viewMode === ViewMode.PATIENT_ABOUT && renderAbout()}
      </div>

      {/* Audio Controls (Floating) */}
      {renderAudioControls()}

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 h-24 bg-slate-800 border-t border-slate-700 flex items-stretch z-40">
        <button 
          onClick={() => setViewMode(ViewMode.PATIENT_HOME)}
          className={`flex-1 flex flex-col items-center justify-center ${viewMode === ViewMode.PATIENT_HOME ? 'bg-slate-700 text-access-highlight' : 'text-slate-400'}`}
        >
          <span className="text-2xl mb-1">📅</span>
          <span className="font-bold text-[10px]">Routine</span>
        </button>
        <button 
          onClick={() => {
            setViewMode(ViewMode.PATIENT_SCANNER);
            setScanResult(null); // Reset on enter
          }}
          className={`flex-1 flex flex-col items-center justify-center border-l border-slate-700 ${viewMode === ViewMode.PATIENT_SCANNER ? 'bg-slate-700 text-access-highlight' : 'text-slate-400'}`}
        >
          <span className="text-2xl mb-1">📄</span>
          <span className="font-bold text-[10px]">Scan</span>
        </button>
        <button 
          onClick={() => {
             setViewMode(ViewMode.PATIENT_OBJECT);
             setObjectDescription(null); // Reset
          }}
          className={`flex-1 flex flex-col items-center justify-center border-l border-slate-700 ${viewMode === ViewMode.PATIENT_OBJECT ? 'bg-slate-700 text-access-highlight' : 'text-slate-400'}`}
        >
          <span className="text-2xl mb-1">👁️</span>
          <span className="font-bold text-[10px]">Object</span>
        </button>
        <button 
          onClick={() => {
             setViewMode(ViewMode.PATIENT_FACE);
             setPersonDescription(null); // Reset
          }}
          className={`flex-1 flex flex-col items-center justify-center border-l border-slate-700 ${viewMode === ViewMode.PATIENT_FACE ? 'bg-slate-700 text-purple-400' : 'text-slate-400'}`}
        >
          <span className="text-2xl mb-1">👤</span>
          <span className="font-bold text-[10px]">People</span>
        </button>
        <button 
          onClick={() => {
             setViewMode(ViewMode.PATIENT_HOBBIES);
          }}
          className={`flex-1 flex flex-col items-center justify-center border-l border-slate-700 ${viewMode === ViewMode.PATIENT_HOBBIES ? 'bg-slate-700 text-pink-400' : 'text-slate-400'}`}
        >
          <span className="text-2xl mb-1">🎨</span>
          <span className="font-bold text-[10px]">Hobbies</span>
        </button>
      </nav>
    </div>
  );
};