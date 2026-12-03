import { Pipe, PipeTransform } from '@angular/core';
import { I18nKey, I18nParams, translate } from './translate';

/** ดึงข้อความจาก bundle: {{ 'login.title' | t }} หรือ {{ 'common.roundN' | t: { round: 3 } }} */
@Pipe({ name: 't', standalone: true })
export class TranslatePipe implements PipeTransform {
  transform(key: I18nKey, params?: I18nParams): string {
    return translate(key, params);
  }
}
