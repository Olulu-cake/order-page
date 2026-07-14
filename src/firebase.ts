import { initializeApp } from 'firebase/app';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

// Define global diagnostic logs
if (typeof window !== 'undefined') {
  (window as any).__firebase_debug_logs = (window as any).__firebase_debug_logs || [];
  
  // Track global runtime errors
  window.addEventListener('error', (event) => {
    const msg = `[RUNTIME ERROR] ${event.message} at ${event.filename}:${event.lineno}:${event.colno}`;
    if (!(window as any).__firebase_debug_logs.includes(msg)) {
      (window as any).__firebase_debug_logs.push(msg);
    }
  });

  // Track unhandled promise rejections
  window.addEventListener('unhandledrejection', (event) => {
    const msg = `[UNHANDLED REJECTION] ${event.reason}`;
    if (!(window as any).__firebase_debug_logs.includes(msg)) {
      (window as any).__firebase_debug_logs.push(msg);
    }
  });
}

export function logDebug(message: string) {
  const timestamp = new Date().toLocaleTimeString();
  const logStr = `[${timestamp}] ${message}`;
  console.log(logStr);
  if (typeof window !== 'undefined') {
    (window as any).__firebase_debug_logs.push(logStr);
  }
}

logDebug('Firebase subsystem loaded. Reading base configuration...');

// Use environment variables if present (for custom deployments like GitHub Pages), otherwise fallback to the managed sandbox configuration
const baseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || firebaseConfig.appId,
  firestoreDatabaseId: import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || firebaseConfig.firestoreDatabaseId || undefined,
};

logDebug(`Detected static projectId from build config: "${baseConfig.projectId}"`);
logDebug(`Static database ID: "${baseConfig.firestoreDatabaseId || '(default)'}"`);

// Check if we are running in the sandbox environment
const isSandbox = typeof window !== 'undefined' && (
  window.location.hostname.includes('run.app') || 
  window.location.hostname.includes('localhost') || 
  window.location.hostname.includes('127.0.0.1')
);

logDebug(`Environment check: hostname = "${typeof window !== 'undefined' ? window.location.hostname : 'node'}", isSandbox = ${isSandbox}`);

// Resolve final configuration dynamically
let config = { ...baseConfig };

if (typeof window !== 'undefined' && !isSandbox) {
  logDebug('Running in production/deployed mode. Attempting to fetch hosting config from /__/firebase/init.json...');
  try {
    // If deployed on Firebase Hosting, try to load the production config dynamically from the environment synchronously
    const xhr = new XMLHttpRequest();
    xhr.open('GET', '/__/firebase/init.json', false); // false makes it synchronous
    xhr.send(null);
    logDebug(`XHR response status: ${xhr.status}`);
    if (xhr.status === 200) {
      const hostingConfig = JSON.parse(xhr.responseText);
      config = {
        ...config,
        ...hostingConfig
      };
      logDebug(`Successfully loaded production hosting config. Deployed Project ID: "${config.projectId}"`);
    } else {
      logDebug(`Could not load /__/firebase/init.json (status: ${xhr.status}). Falling back to static configuration.`);
    }
  } catch (err) {
    logDebug(`Could not fetch dynamic Firebase config synchronously: ${err instanceof Error ? err.message : String(err)}. Falling back to static.`);
  }
}

// Automatically resolve firestoreDatabaseId based on the active project
// If it is the sandbox project, use the custom database ID from config
// Otherwise, use the custom ID if provided in VITE_FIREBASE_FIRESTORE_DATABASE_ID, else default to "(default)" (undefined)
const isSandboxProject = config.projectId === firebaseConfig.projectId;
config.firestoreDatabaseId = import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || 
  (isSandboxProject ? firebaseConfig.firestoreDatabaseId : undefined);

logDebug(`Resolved Firebase Config:
- Project ID: "${config.projectId}"
- Firestore Database ID: "${config.firestoreDatabaseId || '(default)'}"
- Auth Domain: "${config.authDomain}"`);

export const app = initializeApp(config);
logDebug('Firebase App initialized successfully.');

export const db = config.firestoreDatabaseId 
  ? getFirestore(app, config.firestoreDatabaseId)
  : getFirestore(app);
logDebug(`Firestore client created with DB path: "projects/${config.projectId}/databases/${config.firestoreDatabaseId || '(default)'}"`);

export const auth = getAuth(app);
logDebug('Firebase Auth client initialized.');

export async function testConnection(): Promise<{ success: boolean; error?: string }> {
  logDebug('Running database connectivity preflight check...');
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    logDebug('Connectivity check: Handshake resolved (or ignored safe permission error).');
    return { success: true };
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    logDebug(`Connectivity check result: ${errorMsg}`);
    if (errorMsg.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    }
    return { success: false, error: errorMsg };
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {},
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
