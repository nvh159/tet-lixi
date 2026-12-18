import { initializeApp } from "firebase/app";
import { getDatabase, ref, onValue, get, set, update, push, runTransaction } from "firebase/database";
const e = import.meta.env;
const app = initializeApp({
  apiKey: e.VITE_FIREBASE_API_KEY,
  authDomain: e.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: e.VITE_FIREBASE_DATABASE_URL,
  projectId: e.VITE_FIREBASE_PROJECT_ID,
  appId: e.VITE_FIREBASE_APP_ID,
});
export const db = getDatabase(app);
export { ref, onValue, get, set, update, push, runTransaction };
