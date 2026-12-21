/** ถามก่อนออกจากหน้าเมื่อยังมีรายการที่ยังไม่ได้บันทึก (ใช้กับ canDeactivate ของ route) */
export function confirmLeaveIfDirty(dirty: boolean, message: string): boolean {
  return !dirty || window.confirm(message);
}

/** ปิดแท็บหรือรีเฟรชระหว่างที่ยังไม่บันทึก ให้เบราว์เซอร์ถามก่อน */
export function warnBeforeUnloadIfDirty(event: BeforeUnloadEvent, dirty: boolean): void {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = '';
}
