import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator
} from 'firebase/firestore';
import { firebaseConfig } from '../config.js';

// En développement, `VITE_EMULATORS=1 npm run dev` utilise les émulateurs Firebase locaux.
export const useEmulators = import.meta.env.VITE_EMULATORS === '1';
export const configured = useEmulators || !/A_REMPLIR/.test(JSON.stringify(firebaseConfig));

let app, auth, db;
if (configured) {
  app = initializeApp(useEmulators ? { apiKey: 'demo', authDomain: 'localhost', projectId: 'demo-familist', appId: 'demo' } : firebaseConfig);
  auth = getAuth(app);
  try {
    db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
  } catch (e) {
    db = initializeFirestore(app, {});
  }
  if (useEmulators) {
    const host = location.hostname;
    connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, 8080);
  }
}
export { app, auth, db };
