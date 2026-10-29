import { Injectable, inject } from '@angular/core';
import { User, onIdTokenChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { Observable, shareReplay } from 'rxjs';
import { FIREBASE_AUTH } from './firebase.providers';

@Injectable({ providedIn: 'root' })
export class FirebaseAuthClient {
  private readonly auth = inject(FIREBASE_AUTH);

  readonly user$ = new Observable<User | null>((subscriber) =>
    onIdTokenChanged(this.auth, (user) => subscriber.next(user), (error) => subscriber.error(error))
  ).pipe(shareReplay({ bufferSize: 1, refCount: true }));

  /** ล็อกอินด้วยอีเมลภายในกับรหัสผ่านผ่าน Firebase Auth */
  async signIn(email: string, password: string): Promise<void> {
    await signInWithEmailAndPassword(this.auth, email, password);
  }

  /** ออกจากระบบ Firebase */
  signOut(): Promise<void> {
    return signOut(this.auth);
  }
}
