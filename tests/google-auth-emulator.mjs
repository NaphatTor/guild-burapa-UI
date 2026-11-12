import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, createUserWithEmailAndPassword, EmailAuthProvider, GoogleAuthProvider,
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
  await signOut(auth);
  const newGoogle = GoogleAuthProvider.credential(JSON.stringify({ sub: `onboarding-${suffix}`,
    email: `onboarding-${suffix}@example.test`, email_verified: true }));
  const firstGoogle = await signInWithCredential(auth, newGoogle);
  const newUid = firstGoogle.user.uid;
  const chosenEmail = `onboarding-${suffix}@burapa-ed6dd.firebaseapp.com`;
  await linkWithCredential(firstGoogle.user, EmailAuthProvider.credential(chosenEmail, password));
  assert.equal(auth.currentUser.uid, newUid, 'onboarding preserves the Google UID');
  assert.equal(auth.currentUser.email, chosenEmail, 'username resolves to the linked password email');
  await signOut(auth);
  assert.equal((await signInWithEmailAndPassword(auth, chosenEmail, password)).user.uid, newUid);
  await signOut(auth);
  assert.equal((await signInWithCredential(auth, newGoogle)).user.uid, newUid);
  await signOut(auth);
  assert.equal((await signInWithEmailAndPassword(auth, chosenEmail, password)).user.uid, newUid,
    'password login still works after subsequent Google sign-in');
  console.log('Google linking Emulator passed: same UID, Google sign-in, original password login.');
} finally {
  await signOut(auth);
  await deleteApp(app);
}
