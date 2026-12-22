import { initializeApp, FirebaseApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Firestore,
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { OperationType } from './types/programme';

export const isFirebaseConfigured = Boolean(
  firebaseConfig &&
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.firestoreDatabaseId
);

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  appInstance = initializeApp(firebaseConfig);
  authInstance = getAuth(appInstance);
  dbInstance = getFirestore(appInstance, firebaseConfig.firestoreDatabaseId);
}

export const firebaseApp = appInstance;
export const auth = authInstance as Auth;
export const db = dbInstance as Firestore;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = authInstance?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<'online' | 'offline' | 'unconfigured'> {
  if (!dbInstance) return 'unconfigured';
  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
    return 'online';
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.toLowerCase().includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
      return 'offline';
    }
    // Permission denied still confirms the server is reachable.
    return 'online';
  }
}

export async function signInWithGoogle() {
  if (!authInstance) {
    throw new Error('Firebase Authentication is not configured.');
  }
  return signInWithPopup(authInstance, googleProvider);
}

export async function signOutUser() {
  if (!authInstance) return;
  await signOut(authInstance);
}

export function parseReadableError(error: unknown): string {
  const fallback = 'An unexpected error occurred. Please try again.';
  if (!(error instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(error.message) as FirestoreErrorInfo;
    if (parsed.error) {
      if (parsed.error.includes('Quota exceeded')) {
        return 'Daily Firestore quota exceeded. Quota resets at midnight Pacific time.';
      }
      if (parsed.error.toLowerCase().includes('permission')) {
        return `Permission denied for ${parsed.operationType} on ${parsed.path || 'database'}. Verify your role permissions.`;
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  if (error.message.includes('popup-closed-by-user')) {
    return 'Sign-in popup was closed before completing authentication.';
  }
  if (error.message.includes('popup-blocked')) {
    return 'Sign-in popup was blocked by your browser. Please allow pop-ups and try again.';
  }
  return error.message || fallback;
}
