
import { ScanResult, HobbyEntry, Contact } from '../types';

const DOC_DB_KEY = 'clarify_doc_history';
const HOBBY_DB_KEY = 'clarify_hobby_history';
const CONTACTS_DB_KEY = 'clarify_contacts_list';

export interface StoredDocument extends ScanResult {
  id: string;
  timestamp: number;
}

/**
 * Saves a successfully scanned document to the local database.
 * Maintains a history of the last 50 documents.
 */
export const saveScannedDocument = (doc: ScanResult) => {
  try {
    const existingData = localStorage.getItem(DOC_DB_KEY);
    const history: StoredDocument[] = existingData ? JSON.parse(existingData) : [];
    
    const newDoc: StoredDocument = {
      ...doc,
      id: Date.now().toString(),
      timestamp: Date.now()
    };

    // Add to front (newest first)
    const updatedHistory = [newDoc, ...history];
    
    // Limit to 50 items to prevent storage overflow while keeping relevant context
    if (updatedHistory.length > 50) {
      updatedHistory.length = 50;
    }

    localStorage.setItem(DOC_DB_KEY, JSON.stringify(updatedHistory));
    console.log("Document saved to context DB:", newDoc.id);
  } catch (e) {
    console.warn("Failed to save document to local DB", e);
  }
};

/**
 * Retrieves recent document history formatted as a context string for the AI.
 * Returns a summary of the last 10 documents.
 */
export const getDocumentHistoryContext = (): string => {
  try {
    const existingData = localStorage.getItem(DOC_DB_KEY);
    if (!existingData) return "No previous documents scanned.";
    
    const history: StoredDocument[] = JSON.parse(existingData);
    if (history.length === 0) return "No previous documents scanned.";

    // Use last 10 documents for immediate context to keep prompt concise
    const recentDocs = history.slice(0, 10);
    
    return recentDocs.map(doc => {
      let summary = `- [${new Date(doc.timestamp).toLocaleDateString()}] Type: "${doc.docType}" from "${doc.sender}". Action: "${doc.actionRequired}"`;
      if (doc.contextNote) {
        summary += ` Note: "${doc.contextNote}"`;
      }
      return summary;
    }).join('\n');

  } catch (e) {
    console.error("Error reading document history", e);
    return "";
  }
};

/**
 * Saves a hobby progress entry.
 */
export const saveHobbyEntry = (category: string, description: string, imageBase64: string) => {
  try {
    const existingData = localStorage.getItem(HOBBY_DB_KEY);
    const history: HobbyEntry[] = existingData ? JSON.parse(existingData) : [];
    
    const newEntry: HobbyEntry = {
      id: Date.now().toString(),
      timestamp: Date.now(),
      category,
      description,
      imageBase64
    };

    const updatedHistory = [newEntry, ...history];
    
    // Limit to 20 items to prevent local storage quota exceeded errors with images
    if (updatedHistory.length > 20) {
      updatedHistory.length = 20;
    }

    localStorage.setItem(HOBBY_DB_KEY, JSON.stringify(updatedHistory));
  } catch (e) {
    console.warn("Failed to save hobby entry", e);
  }
};

/**
 * Gets list of hobby entries.
 */
export const getHobbyHistory = (): HobbyEntry[] => {
  try {
    const existingData = localStorage.getItem(HOBBY_DB_KEY);
    return existingData ? JSON.parse(existingData) : [];
  } catch (e) {
    console.error("Error reading hobby history", e);
    return [];
  }
};

// --- CONTACTS & VIRTUAL FILE SYSTEM ---

/**
 * Saves contacts to persistent storage.
 */
export const saveContacts = (contacts: Contact[]) => {
  try {
    localStorage.setItem(CONTACTS_DB_KEY, JSON.stringify(contacts));
  } catch (e) {
    console.warn("Failed to save contacts", e);
  }
};

/**
 * Retrieves contacts from persistent storage.
 */
export const getContacts = (): Contact[] | null => {
  try {
    const data = localStorage.getItem(CONTACTS_DB_KEY);
    return data ? JSON.parse(data) : null;
  } catch (e) {
    return null;
  }
};

/**
 * Simulates saving a file to "public/labeled_images/{name}/{no}.jpg".
 * Since we cannot write to the disk in the browser, we save to localStorage
 * using the path as the key.
 */
export const saveLabeledImage = (name: string, number: number, base64: string): string => {
  const cleanName = name.toLowerCase().replace(/\s+/g, '_');
  const path = `public/labeled_images/${cleanName}/${number}.jpg`;
  
  try {
    localStorage.setItem(path, base64);
    console.log(`[Virtual FS] Saved image to: ${path}`);
  } catch (e) {
    console.warn("Failed to save labeled image to virtual FS (likely quota exceeded)", e);
  }
  
  return path;
};
