
import React, { useState, useRef } from 'react';
import { ActivityLog, Task, Contact } from '../types';
import * as StorageService from '../services/storage';
import * as GeminiService from '../services/geminiService';

interface CaregiverViewProps {
  logs: ActivityLog[];
  tasks: Task[];
  setTasks: React.Dispatch<React.SetStateAction<Task[]>>;
  contacts: Contact[];
  setContacts: React.Dispatch<React.SetStateAction<Contact[]>>;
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

export const CaregiverView: React.FC<CaregiverViewProps> = ({ logs, tasks, setTasks, contacts, setContacts, onExit }) => {
  const [activeTab, setActiveTab] = useState<'FEED' | 'TASKS' | 'PEOPLE'>('FEED');
  
  // Task State
  const [newTaskText, setNewTaskText] = useState('');
  const [newTaskTime, setNewTaskTime] = useState('');

  // People State
  const [newPersonName, setNewPersonName] = useState('');
  const [newPersonRelation, setNewPersonRelation] = useState('');
  const [image1, setImage1] = useState<File | null>(null);
  const [image2, setImage2] = useState<File | null>(null);
  const [isTraining, setIsTraining] = useState(false);

  // Handlers
  const addTask = () => {
    if (!newTaskText || !newTaskTime) return;
    const task: Task = {
      id: Date.now().toString(),
      text: newTaskText,
      time: newTaskTime,
      completed: false
    };
    setTasks(prev => [...prev, task]);
    setNewTaskText('');
    setNewTaskTime('');
  };

  const deleteTask = (id: string) => {
    setTasks(prev => prev.filter(t => t.id !== id));
  };

  const handleAddPerson = async () => {
    if (!newPersonName || !newPersonRelation || !image1 || !image2) {
      alert("Please provide name, relation, and both photos.");
      return;
    }

    setIsTraining(true);
    try {
      // 1. Convert images
      const b64_1 = await fileToBase64(image1);
      const b64_2 = await fileToBase64(image2);

      // 2. Generate Description for the AI Context Engine
      // This step is critical because the current patient view uses text-based matching.
      const generatedDescription = await GeminiService.generatePersonDescription(b64_1, b64_2);

      // 3. Save "Files" locally (Simulated to localStorage per requirements)
      const path1 = StorageService.saveLabeledImage(newPersonName, 1, b64_1);
      const path2 = StorageService.saveLabeledImage(newPersonName, 2, b64_2);

      // 4. Create and Save Contact
      const newContact: Contact = {
        id: Date.now().toString(),
        name: newPersonName,
        relation: newPersonRelation,
        description: generatedDescription,
        photoPaths: [path1, path2]
      };

      const updatedContacts = [...contacts, newContact];
      setContacts(updatedContacts);
      StorageService.saveContacts(updatedContacts);

      // Reset Form
      setNewPersonName('');
      setNewPersonRelation('');
      setImage1(null);
      setImage2(null);
      alert(`Saved ${newPersonName}! The app can now recognize them.`);

    } catch (error) {
      console.error("Error adding person:", error);
      alert("Failed to process images. Please try again.");
    } finally {
      setIsTraining(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 text-slate-800 font-sans">
      {/* Header */}
      <header className="bg-white shadow p-4 flex justify-between items-center sticky top-0 z-10">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Caregiver Portal</h1>
          <p className="text-sm text-slate-500">Connected to: Mom's Device</p>
        </div>
        <button onClick={onExit} className="text-blue-600 font-semibold hover:underline">
          Log Out
        </button>
      </header>

      <main className="max-w-4xl mx-auto p-4">
        {/* Tabs */}
        <div className="flex space-x-2 mb-6 overflow-x-auto">
          <button 
            onClick={() => setActiveTab('FEED')}
            className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap ${activeTab === 'FEED' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600'}`}
          >
            Activity Feed
          </button>
          <button 
            onClick={() => setActiveTab('TASKS')}
            className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap ${activeTab === 'TASKS' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600'}`}
          >
            Manage Routine
          </button>
          <button 
            onClick={() => setActiveTab('PEOPLE')}
            className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap ${activeTab === 'PEOPLE' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600'}`}
          >
            People & Recognition
          </button>
        </div>

        {/* ACTIVITY FEED */}
        {activeTab === 'FEED' && (
          <div className="space-y-4">
            {logs.length === 0 && <p className="text-center text-gray-500 py-8">No activity recorded yet today.</p>}
            {logs.slice().reverse().map(log => (
              <div key={log.id} className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex gap-4">
                <div className={`text-2xl p-2 rounded-full h-12 w-12 flex items-center justify-center
                  ${log.type === 'TASK_COMPLETE' ? 'bg-green-100 text-green-600' : ''}
                  ${log.type === 'SCAN_PROCESSED' ? 'bg-yellow-100 text-yellow-600' : ''}
                  ${log.type === 'OBJECT_IDENTIFIED' ? 'bg-purple-100 text-purple-600' : ''}
                  ${log.type === 'FACE_RECOGNIZED' ? 'bg-pink-100 text-pink-600' : ''}
                `}>
                  {log.type === 'TASK_COMPLETE' && '✓'}
                  {log.type === 'SCAN_PROCESSED' && '📄'}
                  {log.type === 'OBJECT_IDENTIFIED' && '👁️'}
                  {log.type === 'FACE_RECOGNIZED' && '👤'}
                  {log.type === 'HOBBY_UPDATED' && '🎨'}
                </div>
                <div className="flex-1">
                   <div className="flex justify-between">
                      <h3 className="font-bold">{log.type.replace('_', ' ')}</h3>
                      <span className="text-sm text-gray-400">{new Date(log.timestamp).toLocaleTimeString()}</span>
                   </div>
                   <p className="text-gray-700 mt-1">{log.details}</p>
                   {log.imagePreview && (
                     <div className="mt-3">
                        <p className="text-xs font-bold text-gray-500 uppercase mb-1">Verification Image</p>
                        <img src={`data:image/jpeg;base64,${log.imagePreview}`} alt="Verification" className="h-32 rounded-lg border border-gray-300" />
                     </div>
                   )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TASK MANAGER */}
        {activeTab === 'TASKS' && (
          <div className="space-y-6">
            <div className="bg-white p-6 rounded-xl shadow-sm">
              <h3 className="font-bold text-lg mb-4">Add New Task</h3>
              <div className="grid gap-4 md:grid-cols-3">
                <input 
                  type="text" 
                  placeholder="Task Description (e.g., Take heart meds)"
                  className="md:col-span-2 p-3 border rounded-lg"
                  value={newTaskText}
                  onChange={(e) => setNewTaskText(e.target.value)}
                />
                <input 
                  type="text" 
                  placeholder="Time (e.g., 9:00 AM)"
                  className="p-3 border rounded-lg"
                  value={newTaskTime}
                  onChange={(e) => setNewTaskTime(e.target.value)}
                />
              </div>
              <button 
                onClick={addTask}
                className="mt-4 w-full bg-green-600 text-white py-3 rounded-lg font-bold hover:bg-green-700 transition"
              >
                Add to Routine
              </button>
            </div>

            <div className="space-y-3">
               {tasks.map(task => (
                 <div key={task.id} className={`p-4 rounded-xl flex justify-between items-center border ${task.completed ? 'bg-gray-50 border-gray-200' : 'bg-white border-blue-100'}`}>
                    <div>
                      <p className={`font-bold text-lg ${task.completed ? 'text-gray-400 line-through' : 'text-slate-800'}`}>{task.text}</p>
                      <p className="text-gray-500">{task.time}</p>
                    </div>
                    <div className="flex items-center gap-4">
                       {task.completed && <span className="text-green-600 font-bold text-sm bg-green-100 px-2 py-1 rounded">DONE</span>}
                       <button onClick={() => deleteTask(task.id)} className="text-red-500 hover:bg-red-50 p-2 rounded">🗑️</button>
                    </div>
                 </div>
               ))}
            </div>
          </div>
        )}

        {/* PEOPLE MANAGER */}
        {activeTab === 'PEOPLE' && (
          <div className="space-y-6">
            {/* Add New Form */}
            <div className="bg-white p-6 rounded-xl shadow-sm border border-blue-200">
              <h3 className="font-bold text-lg mb-4 text-blue-900">Teach New Face</h3>
              <p className="text-sm text-slate-500 mb-4">Upload 2 photos of the person. The AI will learn to recognize them and describe them to the patient.</p>
              
              <div className="grid gap-4 md:grid-cols-2 mb-4">
                 <input 
                    type="text" 
                    placeholder="Name (e.g., Aunt Mary)"
                    className="p-3 border rounded-lg"
                    value={newPersonName}
                    onChange={(e) => setNewPersonName(e.target.value)}
                 />
                 <input 
                    type="text" 
                    placeholder="Relation (e.g., Sister)"
                    className="p-3 border rounded-lg"
                    value={newPersonRelation}
                    onChange={(e) => setNewPersonRelation(e.target.value)}
                 />
              </div>

              <div className="grid gap-4 md:grid-cols-2 mb-6">
                 <div className="border-2 border-dashed border-slate-300 rounded-lg p-4 text-center bg-slate-50">
                    <p className="text-sm font-bold mb-2">Photo 1 (Front)</p>
                    <input 
                      type="file" 
                      accept="image/*"
                      onChange={(e) => setImage1(e.target.files?.[0] || null)}
                      className="text-sm"
                    />
                 </div>
                 <div className="border-2 border-dashed border-slate-300 rounded-lg p-4 text-center bg-slate-50">
                    <p className="text-sm font-bold mb-2">Photo 2 (Angle/Other)</p>
                    <input 
                      type="file" 
                      accept="image/*"
                      onChange={(e) => setImage2(e.target.files?.[0] || null)}
                      className="text-sm"
                    />
                 </div>
              </div>

              <button 
                onClick={handleAddPerson}
                disabled={isTraining}
                className={`w-full py-3 rounded-lg font-bold transition flex items-center justify-center gap-2 ${isTraining ? 'bg-slate-300 text-slate-500' : 'bg-blue-600 text-white hover:bg-blue-700'}`}
              >
                {isTraining ? (
                  <>
                   <span className="animate-spin">⚙️</span> Learning Face Pattern...
                  </>
                ) : (
                  'Save & Train Model'
                )}
              </button>
            </div>

            {/* List */}
            <div>
               <h3 className="font-bold text-slate-700 mb-3">Known People ({contacts.length})</h3>
               <div className="grid gap-4 md:grid-cols-2">
                  {contacts.map((contact, idx) => (
                    <div key={contact.id || idx} className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex gap-4 items-start">
                       <div className="h-12 w-12 rounded-full bg-purple-100 text-purple-600 flex items-center justify-center text-xl shrink-0">
                         👤
                       </div>
                       <div>
                          <h4 className="font-bold text-lg">{contact.name}</h4>
                          <p className="text-blue-600 text-sm font-medium mb-1">{contact.relation}</p>
                          <p className="text-xs text-slate-500 leading-relaxed bg-slate-50 p-2 rounded border border-slate-100">
                            AI Description: "{contact.description}"
                          </p>
                          {contact.photoPaths && (
                            <p className="text-[10px] text-slate-400 mt-2 font-mono truncate w-48">
                              Stored at: {contact.photoPaths[0]}
                            </p>
                          )}
                       </div>
                    </div>
                  ))}
               </div>
            </div>
          </div>
        )}

      </main>
    </div>
  );
};
