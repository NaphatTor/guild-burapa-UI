export function authErrorMessage(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-email':
      return 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
    case 'auth/user-disabled': return 'บัญชีนี้ถูกระงับ กรุณาติดต่อผู้ดูแล';
    case 'auth/too-many-requests': return 'ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่';
    case 'auth/network-request-failed':
    case 'auth/timeout': return 'เชื่อมต่อระบบเข้าสู่ระบบไม่ได้ กรุณาตรวจสอบเครือข่ายแล้วลองใหม่';
    case 'auth/operation-not-allowed': return 'ยังไม่ได้เปิดใช้งานการเข้าสู่ระบบด้วยรหัสผ่าน';
    default: return 'ดำเนินการไม่สำเร็จ กรุณาลองอีกครั้ง';
  }
}
