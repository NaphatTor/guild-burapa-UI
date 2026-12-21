/**
 * ลูกศรซ้าย/ขวา Home และ End เลื่อนไปมาระหว่างแท็บ (WAI-ARIA tabs pattern)
 * คืน index ของแท็บถัดไป หรือ null ถ้าเป็นปุ่มอื่นที่ไม่ต้องจัดการ
 */
/** roving tabindex: เฉพาะแท็บที่เลือกอยู่กด Tab เข้าถึงได้ แท็บอื่นใช้ลูกศรแทน */
export function rovingTabIndex(selected: boolean): 0 | -1 {
  return selected ? 0 : -1;
}

export function nextTabIndex(key: string, index: number, count: number): number | null {
  if (key === 'ArrowRight') return (index + 1) % count;
  if (key === 'ArrowLeft') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}
