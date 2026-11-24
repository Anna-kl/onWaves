import { HttpClient } from '@angular/common/http';
import { CookieService } from 'ngx-cookie-service';
import { of } from 'rxjs';
import { RecordService } from './record.service';
import { Record } from '../app/DTO/classes/records/record';

describe('Авторизация записи по акции без приветственного купона', () => {
  it('передаёт сессию для проверки права на место, даже если купон не используется', () => {
    const post = jasmine.createSpy('post').and.returnValue(of({ code: 201 }));
    const service = new RecordService({ post } as unknown as HttpClient,
      { check: () => true, get: () => 'test-token' } as unknown as CookieService);
    service.saveRecord('master', { usePromoSeat: true, useWelcomeCoupon: false } as Record).subscribe();
    expect(post.calls.mostRecent().args[2].headers.get('Authorization')).toBe('Bearer test-token');
  });
  it('не подставляет авторизацию гостю', () => {
    const post = jasmine.createSpy('post').and.returnValue(of({ code: 201 }));
    const service = new RecordService({ post } as unknown as HttpClient,
      { get: () => '' } as unknown as CookieService);
    service.saveRecord('master', { usePromoSeat: true } as Record).subscribe();
    expect(post.calls.mostRecent().args[2].headers.has('Authorization')).toBeFalse();
  });
});

describe('Мои записи', () => {
  it('читает записи с текущей сессией и передаёт дату параметром запроса', () => {
    const records = [{ id: 'record' }];
    const get = jasmine.createSpy('get').and.returnValue(of(records));
    const token = jasmine.createSpy('token').and.returnValues('first-token', 'renewed-token');
    const service = new RecordService({ get } as unknown as HttpClient,
      { get: token } as unknown as CookieService);
    const date = '24.11.2026, 07:00:00';

    service.getUserRecords('client', date).subscribe();
    service.getUserRecords('client', date).subscribe();

    expect(get.calls.first().args[0]).toMatch(/\/records\/get-user\/client$/);
    expect(get.calls.first().args[1].params).toEqual({ dateTimeStr: date });
    expect(get.calls.first().args[1].headers.get('Authorization')).toBe('Bearer first-token');
    expect(get.calls.mostRecent().args[1].headers.get('Authorization')).toBe('Bearer renewed-token');
    expect(service.recordsUser$.value.map(record => record.id)).toEqual(['record']);
  });
});
