import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Component, DestroyRef } from '@angular/core';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { firstValueFrom, of, throwError } from 'rxjs';
import { CurrencyType } from 'src/app/DTO/enums/currencyType';
import { RecordStatus } from 'src/app/DTO/enums/recordStatus';
import { RecordService } from 'src/services/record.service';
import { ScheduleService } from 'src/services/schedule.service';
import { VerifiedReviewsService } from 'src/services/verified-reviews.service';

import { MyNotesComponent } from './my-notes.component';

describe('MyNotesComponent', () => {
  let component: MyNotesComponent;
  let recordsApi: any;
  let reviews: any;
  const records = [{id:'done',status:RecordStatus.Success,isHasReview:false}, {id:'cancelled',status:RecordStatus.Canceled,isHasReview:false}] as any;

  beforeEach(async () => {
    TestBed.configureTestingModule({});
    recordsApi = {
      getUserRecords: jasmine.createSpy().and.returnValue(of(records)),
      activeMobileVisitRequests: jasmine.createSpy().and.returnValue(of({ code: 200, data: { items: [] } })),
    };
    reviews = { eligibility: jasmine.createSpy().and.returnValue(of({canReview:true})) };
    component = new MyNotesComponent(recordsApi, {} as any, {} as any, {} as any, {} as any, reviews, {} as ScheduleService, TestBed.inject(DestroyRef));
    component.id = 'client';
  });

  it('loads review actions when the record list is opened', async () => {
    await component.getListRecords(); await firstValueFrom(component.notes$!);
    expect(reviews.eligibility).toHaveBeenCalledOnceWith('done'); expect(component.reviewActions['done']?.eligibility?.canReview).toBeTrue();
    expect(component.reviewActions['cancelled']).toBeUndefined();
  });
  it('keeps the records visible and exposes retry when an eligibility request fails', async () => {
    reviews.eligibility.and.returnValue(throwError(() => ({status:500})));
    await component.getListRecords(); expect((await firstValueFrom(component.notes$!))?.map(row => row.record)).toEqual(records);
    expect(component.reviewActions['done']?.error).toBeTruthy(); expect(component.reviewActions['done']?.loading).toBeFalse();
  });
  it('keeps the existing review identifier for the edit action', async () => {
    reviews.eligibility.and.returnValue(of({canReview:false,existingReviewId:'existing',reason:'review_already_exists'}));
    await component.getListRecords(); await firstValueFrom(component.notes$!);
    expect(component.reviewActions['done']?.eligibility?.existingReviewId).toBe('existing');
  });

  it('replaces an active request with its linked booking in a concurrent refresh', async () => {
    recordsApi.activeMobileVisitRequests.and.returnValue(of({ code: 200, data: { items: [
      { id: 'linked-request', serviceName: 'Linked', status: 'AwaitingClient' },
      { id: 'open-request', serviceName: 'Open', status: 'AwaitingMaster' },
    ] } }));
    recordsApi.getUserRecords.and.returnValue(of([{ ...records[0], negotiationRequestId: 'linked-request' }]));
    await component.getListRecords();
    expect((await firstValueFrom(component.notes$!))?.map(row => row.key)).toEqual(['request-open-request', 'record-done']);
  });

  it('показывает причину отказа вместо загрузки записей', async () => {
    recordsApi.getUserRecords.and.returnValue(throwError(() => ({ status: 401 })));
    await component.getListRecords();
    expect(await firstValueFrom(component.notes$!)).toBeNull();
    expect(component.recordsLoadError).toBe('Войдите, чтобы посмотреть свои записи.');

    recordsApi.getUserRecords.and.returnValue(throwError(() => ({ status: 403 })));
    await component.getListRecords();
    expect(await firstValueFrom(component.notes$!)).toBeNull();
    expect(component.recordsLoadError).toBe('Эти записи доступны владельцу профиля.');
  });
});

@Component({ selector: 'app-loader-on-waves', template: '' })
class LoaderStubComponent {}

@Component({ selector: 'app-calendar', template: '' })
class CalendarStubComponent {}

describe('MyNotesComponent template', () => {
  it('renders a visit without a price and keeps the review action for the next visit', async () => {
    const visit = {
      businessProfile: { id: 'master', name: 'Тестовый мастер' },
      start: null,
      duration: 30,
      methodsPayment: [],
    };
    const fixedPrice = { isRange: false, price: 1200, startRange: null, endRange: null, currencyType: CurrencyType.RUB };
    const visits = [
      { ...visit, id: 'unpriced', status: RecordStatus.Created, services: [{ name: 'Услуга без цены', price: null }] },
      {
        ...visit,
        id: 'reviewable',
        status: RecordStatus.Success,
        services: [{ name: 'Завершённая услуга', price: fixedPrice }, { name: 'Бесплатная услуга', price: { ...fixedPrice, price: 0 } }],
      },
    ];
    TestBed.configureTestingModule({
      imports: [CommonModule, RouterTestingModule],
      declarations: [MyNotesComponent, LoaderStubComponent, CalendarStubComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'client' }), queryParamMap: convertToParamMap({}) } } },
        { provide: NgbModal, useValue: {} },
        { provide: VerifiedReviewsService, useValue: { eligibility: () => of({ canReview: true }) } },
      ],
    });
    TestBed.overrideComponent(MyNotesComponent, {
      set: { providers: [
        { provide: RecordService, useValue: { getUserRecords: () => of(visits), activeMobileVisitRequests: () => of({ code: 200, data: { items: [] } }) } },
        { provide: ScheduleService, useValue: {} },
      ] },
    });
    await TestBed.compileComponents();

    const fixture = TestBed.createComponent(MyNotesComponent);
    fixture.detectChanges();

    const list: HTMLElement = fixture.nativeElement;
    const rows = list.querySelectorAll<HTMLElement>('.accordion_tab');
    expect(rows.length).toBe(2);
    expect(rows[0].querySelector('.txt-uslugi-price')?.textContent?.trim()).toBe('Цена не указана');
    expect(rows[0].textContent).toContain('Стоимость не указана');
    expect(rows[0].textContent).not.toContain('0 руб.');
    const prices = Array.from(rows[1].querySelectorAll('.txt-uslugi-price'), price => price.textContent?.trim());
    expect(prices).toEqual(['1200 руб.', '0 руб.']);
    expect(rows[1].querySelector('.note-review button')?.textContent?.trim()).toBe('Оставить отзыв');
  });
});
