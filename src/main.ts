import { platformBrowserDynamic } from '@angular/platform-browser-dynamic';
import { AppModule } from './app/app.module';

/** จุดเริ่มต้นของแอป: bootstrap AppModule ในเบราว์เซอร์ และแสดง error ที่ console หาก bootstrap ล้มเหลว */
platformBrowserDynamic()
  .bootstrapModule(AppModule)
  .catch((error) => console.error(error));
