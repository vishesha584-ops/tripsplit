"use client";
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  getFirestore,
  connectFirestoreEmulator,
  memoryLocalCache,
  type Firestore,
} from "firebase/firestore";

// NEXT_PUBLIC_* values must be referenced literally so Next.js can inline them.
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const useEmulator = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === "1";
if (useEmulator && !config.projectId) {
  // Local development against the Firebase emulator suite: no real project or keys needed.
  Object.assign(config, {
    apiKey: "demo-key",
    projectId: "demo-tripsplit",
    appId: "demo-app",
    authDomain: "demo-tripsplit.firebaseapp.com",
  });
}

export const firebaseConfigured = Boolean(config.apiKey && config.projectId && config.appId);

let app: FirebaseApp | undefined;
let _db: Firestore | undefined;
let _auth: Auth | undefined;

function ensure() {
  if (!firebaseConfigured) throw new Error("Firebase is not configured");
  if (!app) {
    // Integration tests simulate several users by giving each module instance its own named app.
    const name = (globalThis as { __tripsplitAppName?: string }).__tripsplitAppName;
    app = name ? initializeApp(config, name) : getApps().length ? getApp() : initializeApp(config);
    try {
      // Offline cache shared across tabs: the app keeps working on patchy trip connectivity.
      _db = initializeFirestore(app, {
        localCache: useEmulator
          ? memoryLocalCache()
          : persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
        ignoreUndefinedProperties: true,
      });
    } catch {
      _db = getFirestore(app);
    }
    _auth = getAuth(app);
    if (useEmulator) {
      connectFirestoreEmulator(_db!, "127.0.0.1", 8080);
      connectAuthEmulator(_auth, "http://127.0.0.1:9099", { disableWarnings: true });
    }
  }
}

export function db(): Firestore {
  ensure();
  return _db!;
}

export function auth(): Auth {
  ensure();
  return _auth!;
}
