import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { of } from 'rxjs';
import { ScheduleService } from '../../../../services/schedule.service';
import { BookingNoticeComponent } from './booking-notice.component';

describe('Минимальный срок онлайн-записи мастера', () => {
  const defaults = { minBookingNoticeMinutes: null, effectiveMinLeadTimeMinutes: 120,
    defaultMinLeadTimeMinutes: 120, maximumMinBookingNoticeMinutes: 10080 };
  let api: jasmine.SpyObj<ScheduleService>;

  beforeEach(() => {
    api = jasmine.createSpyObj('ScheduleService', ['getBookingNotice', 'saveBookingNotice']);
    api.getBookingNotice.and.returnValue(of({ code: 200, message: '', data: defaults }));
    TestBed.configureTestingModule({
      imports: [FormsModule],
      declarations: [BookingNoticeComponent],
      providers: [{ provide: ScheduleService, useValue: api }],
    });
  });

  it('проверяет диапазон перед запросом, сохраняет 12 часов и сбрасывает настройку сайта', () => {
    const fixture = TestBed.createComponent(BookingNoticeComponent);
    const component = fixture.componentInstance;
    component.profileId = 'master';
    fixture.detectChanges();
    expect(component.hours).toBe(2);

    component.hours = 12;
    component.minutes = 60;
    component.save();
    expect(component.error).toContain('от 0 до 59');
    expect(api.saveBookingNotice).not.toHaveBeenCalled();

    component.minutes = 0;
    api.saveBookingNotice.and.returnValue(of({ code: 200, message: '', data: {
      ...defaults, minBookingNoticeMinutes: 720, effectiveMinLeadTimeMinutes: 720,
    }}));
    component.save();
    expect(api.saveBookingNotice).toHaveBeenCalledWith('master', 720);
    expect(component.settings?.effectiveMinLeadTimeMinutes).toBe(720);

    api.saveBookingNotice.and.returnValue(of({ code: 200, message: '', data: defaults }));
    component.reset();
    expect(api.saveBookingNotice).toHaveBeenCalledWith('master', null);
    expect(component.hours).toBe(2);
  });
});
