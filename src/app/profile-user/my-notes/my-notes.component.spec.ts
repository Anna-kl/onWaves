import { TestBed } from '@angular/core/testing';
import { DestroyRef } from '@angular/core';
import { firstValueFrom, of, throwError } from 'rxjs';
import { RecordStatus } from 'src/app/DTO/enums/recordStatus';

import { MyNotesComponent } from './my-notes.component';

describe('MyNotesComponent', () => {
  let component: MyNotesComponent;
  let recordsApi: any;
  let reviews: any;
  const records = [{id:'done',status:RecordStatus.Success,isHasReview:false}, {id:'cancelled',status:RecordStatus.Canceled,isHasReview:false}] as any;

  beforeEach(async () => {
    TestBed.configureTestingModule({});
    recordsApi = { getUserRecords: jasmine.createSpy().and.returnValue(of(records)) };
    reviews = { eligibility: jasmine.createSpy().and.returnValue(of({canReview:true})) };
    component = new MyNotesComponent(recordsApi, {} as any, {} as any, {} as any, {} as any, reviews, TestBed.inject(DestroyRef));
    component.id = 'client';
  });

  it('loads review actions when the record list is opened', async () => {
    await component.getListRecords(); await firstValueFrom(component.records$!);
    expect(reviews.eligibility).toHaveBeenCalledOnceWith('done'); expect(component.reviewActions['done']?.eligibility?.canReview).toBeTrue();
    expect(component.reviewActions['cancelled']).toBeUndefined();
  });
  it('keeps the records visible and exposes retry when an eligibility request fails', async () => {
    reviews.eligibility.and.returnValue(throwError(() => ({status:500})));
    await component.getListRecords(); expect(await firstValueFrom(component.records$!)).toEqual(records);
    expect(component.reviewActions['done']?.error).toBeTruthy(); expect(component.reviewActions['done']?.loading).toBeFalse();
  });
  it('keeps the existing review identifier for the edit action', async () => {
    reviews.eligibility.and.returnValue(of({canReview:false,existingReviewId:'existing',reason:'review_already_exists'}));
    await component.getListRecords(); await firstValueFrom(component.records$!);
    expect(component.reviewActions['done']?.eligibility?.existingReviewId).toBe('existing');
  });
});
