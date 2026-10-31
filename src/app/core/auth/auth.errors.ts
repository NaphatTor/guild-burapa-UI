/** True when Firebase rejected the username or password themselves (not a network or account problem). */
export function isCredentialError(error: unknown): boolean {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
  return code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password';
}

/** แปลง error ตอนเข้าสู่ระบบเป็นข้อความไทยที่ผู้ใช้อ่านเข้าใจ โดยไม่เปิดเผยว่าผิดที่ชื่อผู้ใช้หรือรหัสผ่าน */
export function authErrorMessage(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-email':
      return 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
    // Client-side validation (see AuthService.login): the specific rule is shown, not a generic failure.
    case 'app/invalid-username': return 'ชื่อผู้ใช้ต้องยาว 3–50 ตัว และใช้เฉพาะ A–Z, a–z, 0–9, จุด, ขีดกลาง หรือขีดล่าง';
    case 'app/invalid-password': return 'รหัสผ่านต้องยาว 6–20 ตัวอักษร';
    case 'auth/user-disabled': return 'บัญชีนี้ถูกระงับ';
    case 'auth/too-many-requests': return 'ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่';
    case 'auth/network-request-failed':
    case 'auth/timeout': return 'เชื่อมต่อระบบเข้าสู่ระบบไม่ได้ กรุณาตรวจสอบเครือข่ายแล้วลองใหม่';
    case 'auth/operation-not-allowed': return 'ยังไม่ได้เปิดใช้งานการเข้าสู่ระบบด้วยรหัสผ่าน';
    // Wrong Firebase web config (API key or project): say so instead of the generic failure.
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/configuration-not-found': return 'ยังไม่ได้ตั้งค่าระบบเข้าสู่ระบบให้ถูกต้อง กรุณาติดต่อผู้ดูแล';
    default: return 'ดำเนินการไม่สำเร็จ กรุณาลองอีกครั้ง';
  }
}
