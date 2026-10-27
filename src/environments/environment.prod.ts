import type { FirebaseOptions } from 'firebase/app';

export const environment = {
  production: true,
  // Fill from the deployed backend URL before enabling API integration.
  apiBaseUrl: 'https://REPLACE_WITH_BACKEND_HOST/api/v1',
  internalEmailDomain: 'burapa-ed6dd.firebaseapp.com',
  // Existing Firebase Web App: Guild Burapa. Web config is public configuration.
  firebase: {
    apiKey: 'AIzaSyALLGUl34ZXPTaST36pb1ZcPCGv1fNnmZ8',
    authDomain: 'burapa-ed6dd.firebaseapp.com',
    projectId: 'burapa-ed6dd',
    storageBucket: 'burapa-ed6dd.firebasestorage.app',
    messagingSenderId: '866184208000',
    appId: '1:866184208000:web:b2baf811bd09a1834a1065'
  } satisfies FirebaseOptions,
  emulators: {
    enabled: false,
    authUrl: ''
  }
};
