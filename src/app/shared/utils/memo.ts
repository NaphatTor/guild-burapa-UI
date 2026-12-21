/**
 * จำผลคำนวณล่าสุดไว้ และคืนค่าเดิมจนกว่าค่าใน deps จะเปลี่ยน (เทียบทีละตัวด้วย ===)
 * ใช้กับ getter ที่ template เรียกซ้ำหลายครั้งในทุกรอบ change detection เช่น รายการที่ต้องกรองหรือเรียงใหม่
 *
 * ข้อแม้: deps ทุกตัวต้องเป็นค่า primitive หรือ array/object ที่ถูก "แทนที่ด้วยตัวใหม่" ทุกครั้งที่ข้อมูลเปลี่ยน
 * ห้ามใช้กับข้อมูลที่ถูกแก้ค่าในตัวเอง (เช่น row.kind = ...) เพราะ === จะมองไม่เห็นการเปลี่ยนแปลงและได้ค่าค้าง
 */
export class Memo<T> {
  private deps: readonly unknown[] | null = null;
  private value!: T;

  get(deps: readonly unknown[], compute: () => T): T {
    if (!this.deps || deps.length !== this.deps.length || deps.some((dep, index) => dep !== this.deps![index])) {
      this.value = compute();
      this.deps = deps;
    }
    return this.value;
  }
}
