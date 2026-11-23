import { HttpClientTestingModule } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { provideMockStore } from '@ngrx/store/testing';
import { CookieService } from 'ngx-cookie-service';
import { of } from 'rxjs';
import { LoginService } from '../../auth/login.service';
import { selectProfileMainClient } from '../../ngrx-store/mainClient/store.select';
import { BusService } from 'src/services/busService';
import { ServiceRegisterBusinessProfile } from 'src/services/service-register-business';
import { PersonalPageModule } from '../personal-page.module';

import { PersonalPageUserComponent } from './personal-page-user.component';

describe('PersonalPageUserComponent', () => {
  let component: PersonalPageUserComponent;
  let fixture: ComponentFixture<PersonalPageUserComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PersonalPageModule, HttpClientTestingModule, RouterTestingModule],
      providers: [
        provideMockStore({ selectors: [{ selector: selectProfileMainClient, value: null }] }),
        CookieService,
        BusService,
        { provide: LoginService, useValue: {} },
        { provide: ServiceRegisterBusinessProfile, useValue: { getCities: () => Promise.resolve(of(['Кашира'])) } },
      ],
    })
    .compileComponents();

    fixture = TestBed.createComponent(PersonalPageUserComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
    expect(component.cities).toEqual(['Кашира']);
  });
});
