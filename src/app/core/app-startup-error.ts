/**
 * แสดงข้อความบนหน้าเว็บเมื่อเริ่มระบบไม่สำเร็จ (เช่น ค่า Firebase ผิดหรือเชื่อมต่อไม่ได้)
 * ใช้ textContent เท่านั้น จึงไม่มีการนำข้อความ error ไปเป็น HTML และถ้ามีกล่องนี้อยู่แล้วจะไม่สร้างซ้ำ
 */
export function showBootstrapError(doc: Document, error: unknown): void {
  console.error(error);
  if (doc.getElementById('bootstrap-error')) return;

  const box = doc.createElement('div');
  box.id = 'bootstrap-error';
  box.setAttribute('role', 'alert');
  box.style.padding = '24px';
  box.style.color = '#f5f5f5';
  box.style.fontFamily = 'inherit';

  const title = doc.createElement('p');
  title.textContent = 'เริ่มระบบไม่สำเร็จ';
  title.style.fontWeight = '700';
  title.style.margin = '0 0 8px';

  const detail = doc.createElement('p');
  detail.textContent = 'ตั้งค่าระบบไม่ถูกต้องหรือเชื่อมต่อไม่ได้ กรุณาติดต่อผู้ดูแล';
  detail.style.margin = '0 0 16px';

  const button = doc.createElement('button');
  button.type = 'button';
  button.textContent = 'โหลดหน้าใหม่';
  button.style.color = '#f5f5f5';
  button.style.background = 'transparent';
  button.style.border = '1px solid #f5f5f5';
  button.style.borderRadius = '6px';
  button.style.padding = '8px 16px';
  button.style.font = 'inherit';
  button.style.cursor = 'pointer';
  button.addEventListener('click', () => doc.defaultView?.location.reload());

  box.append(title, detail, button);
  doc.body.appendChild(box);
}
