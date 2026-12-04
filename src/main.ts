import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';
import { AppModule } from './app/app.module';
import { showBootstrapError } from './app/core/app-startup-error';

/** จุดเริ่มต้นของแอป: bootstrap AppModule ในเบราว์เซอร์ และแสดงข้อความบนหน้าเว็บเมื่อ bootstrap ล้มเหลว */
platformBrowserDynamic()
  .bootstrapModule(AppModule)
  .catch((error) => showBootstrapError(document, error));
