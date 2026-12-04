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
    case 'app/invalid-username':
      return 'ชื่อผู้ใช้ต้องยาว 3–50 ตัว และใช้เฉพาะ A–Z, a–z, 0–9, . - หรือ _';
    case 'app/invalid-password':
      return 'รหัสผ่านต้องยาว 6–20 ตัวอักษร';
    case 'auth/user-disabled':
      return 'บัญชีนี้ถูกระงับ';
    case 'auth/too-many-requests':
      return 'ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่';
    case 'auth/network-request-failed':
    case 'auth/timeout':
      return 'เชื่อมต่อระบบเข้าสู่ระบบไม่ได้ กรุณาตรวจสอบเครือข่ายแล้วลองใหม่';
    case 'auth/operation-not-allowed':
      return 'ยังไม่ได้เปิดใช้งานวิธีเข้าสู่ระบบนี้ กรุณาติดต่อผู้ดูแล';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'ยกเลิกการเข้าสู่ระบบด้วย Google แล้ว';
    case 'auth/popup-blocked':
      return 'เบราว์เซอร์ปิดกั้นหน้าต่าง Google กรุณาอนุญาตป๊อปอัปแล้วลองใหม่';
    case 'auth/unauthorized-domain':
      return 'ยังไม่ได้อนุญาตโดเมนนี้ให้เข้าสู่ระบบ กรุณาติดต่อผู้ดูแล';
    case 'auth/credential-already-in-use':
      return 'Google นี้ผูกกับบัญชีอื่นแล้ว กรุณาติดต่อผู้ดูแล';
    case 'auth/provider-already-linked':
      return 'บัญชีนี้ผูก Google ไว้แล้ว';
    case 'auth/email-already-in-use':
      return 'ชื่อผู้ใช้นี้ถูกใช้แล้ว กรุณาเลือกชื่ออื่น';
    case 'auth/account-exists-with-different-credential':
      return 'อีเมลนี้มีบัญชีอยู่แล้ว กรุณาเข้าสู่ระบบด้วยวิธีเดิมแล้วผูก Google';
    case 'auth/requires-recent-login':
      return 'กรุณาออกจากระบบและเข้าสู่ระบบใหม่ก่อนผูก Google';
    // Wrong Firebase web config (API key or project): say so instead of the generic failure.
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/configuration-not-found':
      return 'ยังไม่ได้ตั้งค่าระบบเข้าสู่ระบบให้ถูกต้อง กรุณาติดต่อผู้ดูแล';
    default:
      return 'ดำเนินการไม่สำเร็จ กรุณาลองอีกครั้ง';
  }
}
