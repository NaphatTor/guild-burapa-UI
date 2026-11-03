import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, createUserWithEmailAndPassword, GoogleAuthProvider,
  linkWithCredential, signInWithCredential, signInWithEmailAndPassword, signOut } from 'firebase/auth';

// Fixed loopback endpoint and synthetic accounts only. Never uses production Auth.
const app = initializeApp({ apiKey: 'demo-key', projectId: 'burapa-ed6dd', appId: 'google-local-test' });
const auth = getAuth(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9098', { disableWarnings: true });
const suffix = Date.now();
const email = `google-link-${suffix}@burapa-ed6dd.firebaseapp.com`;
const password = 'local-test-only';
const google = GoogleAuthProvider.credential(JSON.stringify({ sub: `google-${suffix}`,
  email: `google-${suffix}@example.test`, email_verified: true }));
try {
  const original = await createUserWithEmailAndPassword(auth, email, password);
  const uid = original.user.uid;
  const linked = await linkWithCredential(original.user, google);
  assert.equal(linked.user.uid, uid, 'link preserves the existing profile UID');
  assert.ok(linked.user.providerData.some(item => item.providerId === 'google.com'));
  await signOut(auth);
  const viaGoogle = await signInWithCredential(auth, google);
  assert.equal(viaGoogle.user.uid, uid, 'Google returns to the original member account');
  await signOut(auth);
  const viaPassword = await signInWithEmailAndPassword(auth, email, password);
  assert.equal(viaPassword.user.uid, uid, 'the original username/password remains usable');
  console.log('Google linking Emulator passed: same UID, Google sign-in, original password login.');
} finally {
  await signOut(auth);
  await deleteApp(app);
}
