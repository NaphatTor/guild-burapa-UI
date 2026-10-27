import assert from 'node:assert/strict';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, onIdTokenChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';

// This script seeds only the local, ephemeral Auth Emulator. Never sends credentials to cloud Firebase.
const endpoint = 'http://127.0.0.1:9098';
const email = `phase1b-${Date.now()}@burapa-ed6dd.firebaseapp.com`;
const password = 'local-test-123';
const response = await fetch(`${endpoint}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password, returnSecureToken: true })
});
assert.equal(response.ok, true, `Local account setup returned ${response.status}`);
const app = initializeApp({ apiKey: 'demo-api-key', projectId: 'burapa-ed6dd', appId: 'emulator-smoke-test' });
const auth = getAuth(app);
connectAuthEmulator(auth, endpoint, { disableWarnings: true });
const events = [];
const unsubscribe = onIdTokenChanged(auth, (user) => events.push(user?.uid ?? null));
await auth.authStateReady();
assert.equal(auth.currentUser, null);
const credential = await signInWithEmailAndPassword(auth, email, password);
assert.equal(auth.currentUser?.uid, credential.user.uid);
assert.equal(events.includes(credential.user.uid), true);
assert.ok(await credential.user.getIdToken());
await signOut(auth);
assert.equal(auth.currentUser, null);
assert.equal(events.at(-1), null);
unsubscribe();
console.log('Auth Emulator smoke passed: initial state, username email login, ID token, sign-out state. No cloud writes.');
