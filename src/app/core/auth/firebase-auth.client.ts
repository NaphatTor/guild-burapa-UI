import { Injectable, inject } from '@angular/core';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  User,
  linkWithCredential,
  linkWithPopup,
  onIdTokenChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { Observable, map, shareReplay } from 'rxjs';
import { FIREBASE_AUTH } from './firebase.providers';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class FirebaseAuthClient {
  private readonly auth = inject(FIREBASE_AUTH);

  readonly user$ = new Observable<User | null>((subscriber) =>
    onIdTokenChanged(
      this.auth,
      (user) => subscriber.next(user),
      (error) => subscriber.error(error),
    ),
  ).pipe(shareReplay({ bufferSize: 1, refCount: true }));

  readonly googleLinked$ = this.user$.pipe(
    map((user) => !!user?.providerData.some((provider) => provider.providerId === 'google.com')),
  );

  private googleProvider(): GoogleAuthProvider {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  }

  async signInGoogle(): Promise<void> {
    await signInWithPopup(this.auth, this.googleProvider());
  }

  /** Link credentials to the Google UID; passwords go directly to Firebase only. */
  async setupPassword(uid: string, username: string, password: string): Promise<void> {
    const user = this.auth.currentUser;
    if (!user || user.uid !== uid) throw new Error('AUTHENTICATION_REQUIRED');
    await user.reload();
    if (this.auth.currentUser?.uid !== uid) throw new Error('AUTHENTICATION_REQUIRED');
    const email = `${username}@${environment.internalEmailDomain}`;
    if (user.providerData.some((provider) => provider.providerId === 'password')) {
      // Resume after a lost response without replacing an already linked password.
      if (user.email !== email)
        throw Object.assign(new Error('Username already linked'), { code: 'auth/email-already-in-use' });
      return;
    }
    await linkWithCredential(user, EmailAuthProvider.credential(email, password));
  }

  async linkGoogle(): Promise<void> {
    const user = this.auth.currentUser;
    if (!user) throw Object.assign(new Error('Sign in first'), { code: 'app/sign-in-required' });
    await linkWithPopup(user, this.googleProvider());
    await user.getIdToken(true);
  }

  /** ล็อกอินด้วยอีเมลภายในกับรหัสผ่านผ่าน Firebase Auth */
  async signIn(email: string, password: string): Promise<void> {
    await signInWithEmailAndPassword(this.auth, email, password);
  }

  /** ออกจากระบบ Firebase */
  signOut(): Promise<void> {
    return signOut(this.auth);
  }
}
