import { NgModule, inject, provideAppInitializer } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { AppComponent } from './app-root/app.component';
import { AppRoutingModule } from './app-routing.module';
import { CoreModule } from './core/core.module';
import { AuthService } from './core/auth/auth.service';
import { firebaseBearerInterceptor } from './core/api';

@NgModule({
  declarations: [AppComponent],
  imports: [BrowserModule, BrowserAnimationsModule, CoreModule, AppRoutingModule],
  providers: [
    provideHttpClient(withInterceptors([firebaseBearerInterceptor])),
    provideAppInitializer(() => {
      inject(AuthService);
    }),
  ],
  bootstrap: [AppComponent],
})
export class AppModule {}
