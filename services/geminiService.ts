
import { GoogleGenAI, Type, Modality } from "@google/genai";
import * as StorageService from './storage';
import { Contact } from "../types";

// Initialize Gemini Client
const ai = new GoogleGenAI({ apiKey: "AIzaSyCEwcki45mW6fGFNjRuFaAwhmmsy2_jAT0" });

/**
 * Analyzes a document image or PDF to extract simple, actionable information.
 */
export const analyzeDocument = async (base64Data: string, mimeType: string, contactsContext: string): Promise<any> => {
  try {
    // Retrieve history from the "Database"
    const historyContext = StorageService.getDocumentHistoryContext();

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType,
              data: base64Data,
            },
          },
          {
            text: `Analyze this document for a user with dementia. 
            Simplify everything. Remove legalese. 
            
            === CONTEXT DATA ===
            1. Known Contacts: ${contactsContext}
            2. PREVIOUSLY SCANNED DOCUMENTS (History):
            ${historyContext}
            
            === INSTRUCTIONS ===
            - Identify the sender and document type.
            - If the sender matches a 'Known Contact', mention it warmly.
            - CHECK THE HISTORY: If this document looks similar to a previous one (e.g., same sender, recurring bill), mention this connection in the 'contextNote'. 
              Example: "This is your monthly electric bill, just like the one we scanned last month."
            - Return JSON.
            `
          },
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            docType: { type: Type.STRING, description: "Simple name, e.g., Electric Bill" },
            sender: { type: Type.STRING, description: "Who sent it" },
            actionRequired: { type: Type.STRING, description: "What needs to be done? Keep it very short." },
            contextNote: { type: Type.STRING, description: "Optional note linking to known contacts or previous history." },
          },
          required: ["docType", "sender", "actionRequired"],
        },
      },
    });

    let text = response.text || "{}";
    
    // Robust JSON extraction: remove markdown code blocks if present
    if (text.includes("```")) {
      text = text.replace(/```json/g, "").replace(/```/g, "").trim();
    }
    // Ensure we only parse between the first { and last }
    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1) {
      text = text.substring(firstBrace, lastBrace + 1);
    }

    const json = JSON.parse(text);

    const result = {
      docType: json.docType || "Document",
      sender: json.sender || "Unknown",
      actionRequired: json.actionRequired || "No action needed.",
      contextNote: json.contextNote || undefined
    };

    // SAVE to Database
    StorageService.saveScannedDocument(result);

    return result;

  } catch (error) {
    console.error("Error analyzing document:", error);
    throw error;
  }
};

/**
 * Identifies an object in an image and provides a simple explanation.
 */
export const identifyObject = async (base64Image: string): Promise<string> => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: "image/jpeg",
              data: base64Image,
            },
          },
          {
            text: "Identify the main object in this photo. Explain what it is and how to use it safely in 2 very simple, warm sentences. Avoid complex words."
          },
        ],
      },
    });
    return response.text || "I couldn't quite see what that was. Please try again.";
  } catch (error) {
    console.error("Error identifying object:", error);
    return "I'm having trouble connecting. Please check your internet.";
  }
};

/**
 * Recognizes a person based on context descriptions.
 * Uses Gemini's multimodal vision capabilities to match faces against descriptions.
 */
export const recognizePerson = async (base64Image: string, contacts: Contact[]): Promise<string> => {
  try {
    const contactsContext = contacts.map(c => `- ${c.name} (${c.relation}): ${c.description}`).join('\n');

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: "image/jpeg",
              data: base64Image,
            },
          },
          {
            text: `
            The user is a dementia patient asking "Who is this?".
            
            === KNOWN PEOPLE ===
            ${contactsContext}
            
            === INSTRUCTIONS ===
            1. Analyze the face in the image.
            2. Compare it to the descriptions of 'KNOWN PEOPLE'.
            3. If there is a strong match, say: "It looks like [Name], your [Relation]."
            4. If there is NO match, describe the person warmly and simply. (e.g., "I see a kind gentleman with glasses and a beard.")
            5. Keep the response under 20 words. Be comforting.
            `
          },
        ],
      },
    });
    return response.text || "I see a person, but I'm not sure who it is.";
  } catch (error) {
    console.error("Error recognizing person:", error);
    return "I'm having trouble seeing the person clearly.";
  }
};

/**
 * Generates a physical description from reference photos to help identifying the person later.
 */
export const generatePersonDescription = async (image1Base64: string, image2Base64: string): Promise<string> => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: {
        parts: [
          { inlineData: { mimeType: "image/jpeg", data: image1Base64 } },
          { inlineData: { mimeType: "image/jpeg", data: image2Base64 } },
          {
            text: `
            Here are two photos of the same person. 
            Generate a concise physical description of this person to help identify them later (e.g., age approx, hair color/style, glasses, facial hair, distinctive features).
            Keep it under 20 words.
            `
          }
        ]
      }
    });
    return response.text.trim();
  } catch (error) {
    console.error("Error generating person description:", error);
    return "A known contact.";
  }
}

/**
 * Analyzes a hobby photo to generate a description and encouragement.
 */
export const analyzeHobbyProgress = async (base64Image: string): Promise<{ category: string, description: string }> => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: "image/jpeg",
              data: base64Image,
            },
          },
          {
            text: `
            The user has uploaded a photo of a hobby they are working on.
            
            === INSTRUCTIONS ===
            1. Identify the hobby category (e.g., "Painting", "Knitting", "Pottery", "Gardening").
            2. Provide a warm, encouraging, and specific compliment about the progress shown in the image.
            3. Keep description under 15 words.
            4. Do not start with "I see" or "This is". Just give the compliment.
            `
          },
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            category: { type: Type.STRING, description: "One or two word category of the hobby" },
            description: { type: Type.STRING, description: "Encouraging comment about the progress" }
          },
          required: ["category", "description"]
        }
      }
    });

    const jsonStr = response.text.trim();
    // Minimal parse handling if raw text wrapped in code blocks
    const cleanJson = jsonStr.replace(/```json/g, "").replace(/```/g, "").trim();
    return JSON.parse(cleanJson);
  } catch (error) {
    console.error("Error analyzing hobby:", error);
    return { category: "Hobby", description: "Lovely progress on your hobby!" };
  }
};

/**
 * Generates speech from text using Gemini TTS.
 */
export const generateSpeech = async (text: string): Promise<ArrayBuffer | null> => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: text }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' }, // Kore is often calm/warm
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) return null;

    // Manual decode as per guidelines (simplified for browser environment using standard atob/Uint8Array)
    const binaryString = atob(base64Audio);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;

  } catch (error) {
    console.error("TTS Error:", error);
    return null;
  }
};
