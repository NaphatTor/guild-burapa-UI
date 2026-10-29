import { InjectionToken, inject } from '@angular/core';
import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import { Auth, connectAuthEmulator, getAuth } from 'firebase/auth';
import { environment } from '../../../environments/environment';

export const FIREBASE_APP = new InjectionToken<FirebaseApp>('FIREBASE_APP', {
  providedIn: 'root',
  factory: () => getApps().some((app) => app.name === '[DEFAULT]')
    ? getApp()
    : initializeApp(environment.firebase)
});

// Connect synchronously before any auth operation or auth-state subscription.
export const FIREBASE_AUTH = new InjectionToken<Auth>('FIREBASE_AUTH', {
  providedIn: 'root',
  factory: () => {
    const auth = getAuth(injectFirebaseApp());
    if (environment.emulators.enabled && !auth.emulatorConfig) {
      connectAuthEmulator(auth, environment.emulators.authUrl);
    }
    return auth;
  }
});

/** คืน Firebase app และตรวจว่า projectId/appId ตรงกับ environment ป้องกันเชื่อมผิดโปรเจกต์ */
function injectFirebaseApp(): FirebaseApp {
  const app = inject(FIREBASE_APP);
  if (app.options.projectId !== environment.firebase.projectId || app.options.appId !== environment.firebase.appId) {
    throw new Error('Firebase project does not match the configured project.');
  }
  return app;
}
