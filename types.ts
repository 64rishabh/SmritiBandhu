
export enum ViewMode {
  LANDING = 'LANDING',
  PATIENT_HOME = 'PATIENT_HOME',
  PATIENT_SCANNER = 'PATIENT_SCANNER',
  PATIENT_OBJECT = 'PATIENT_OBJECT',
  PATIENT_FACE = 'PATIENT_FACE',
  PATIENT_HOBBIES = 'PATIENT_HOBBIES',
  PATIENT_ABOUT = 'PATIENT_ABOUT',
  CAREGIVER_DASHBOARD = 'CAREGIVER_DASHBOARD'
}

export interface Task {
  id: string;
  text: string;
  time: string;
  completed: boolean;
}

export interface ScanResult {
  docType: string;
  sender: string;
  actionRequired: string;
  contextNote?: string;
}

export interface ActivityLog {
  id: string;
  timestamp: number;
  type: 'TASK_COMPLETE' | 'SCAN_PROCESSED' | 'OBJECT_IDENTIFIED' | 'FACE_RECOGNIZED' | 'HOBBY_UPDATED';
  details: string;
  imagePreview?: string; // Base64 for caregiver verification
}

export interface Contact {
  id?: string;
  name: string;
  relation: string;
  description: string; // Visual description for AI matching
  photoPaths?: string[]; // Virtual paths to stored images
}

export interface HobbyEntry {
  id: string;
  timestamp: number;
  category: string;
  description: string;
  imageBase64: string;
}

export interface UserProfile {
  name: string;
  address: string;
  emergencyContact: {
    name: string;
    relation: string;
    phone: string;
  };
  medicalInfo: string[];
}
