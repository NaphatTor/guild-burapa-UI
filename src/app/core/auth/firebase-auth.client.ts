import { Injectable, inject } from '@angular/core';
import { GoogleAuthProvider, User, linkWithPopup, onIdTokenChanged, signInWithPopup, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { Observable, map, shareReplay } from 'rxjs';
import { FIREBASE_AUTH } from './firebase.providers';

@Injectable({ providedIn: 'root' })
export class FirebaseAuthClient {
  private readonly auth = inject(FIREBASE_AUTH);

  readonly user$ = new Observable<User | null>((subscriber) =>
    onIdTokenChanged(this.auth, (user) => subscriber.next(user), (error) => subscriber.error(error))
  ).pipe(shareReplay({ bufferSize: 1, refCount: true }));

  readonly googleLinked$ = this.user$.pipe(map(user => !!user?.providerData.some(provider => provider.providerId === 'google.com')));

  private googleProvider(): GoogleAuthProvider {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  }

  async signInGoogle(): Promise<void> {
    await signInWithPopup(this.auth, this.googleProvider());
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
