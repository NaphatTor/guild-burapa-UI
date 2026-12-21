import { Pipe, PipeTransform } from '@angular/core';
import { I18nKey, I18nParams, translate } from './translate';

/** ดึงข้อความจาก bundle: {{ 'loginPage.title' | translate }} หรือ {{ 'common.roundN' | translate: { round: 3 } }} */
@Pipe({ name: 'translate', standalone: true })
export class TranslatePipe implements PipeTransform {
  /** แปลงค่าที่เทมเพลตส่งให้ pipe แล้วคืนผลสำหรับแสดง */
  transform(key: I18nKey, params?: I18nParams): string {
    return translate(key, params);
  }
}
