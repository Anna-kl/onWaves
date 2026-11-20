import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { HttpResponse } from '@angular/common/http';
import { Subject, of } from 'rxjs';
import { VerifiedReviewsService } from 'src/services/verified-reviews.service';

import { ReviewsUserComponent } from './reviews-user.component';

describe('ReviewsUserComponent', () => {
  let component: ReviewsUserComponent;
  let fixture: ComponentFixture<ReviewsUserComponent>;
  let upload: Subject<any>;
  let api: any;

  beforeEach(async () => {
    upload = new Subject();
    api = { initiateUpload: jasmine.createSpy().and.returnValue(of({ id: 'new-ticket', kind: 'photo', status: 'uploading' })),
      upload: jasmine.createSpy().and.returnValue(upload), removeDraft: jasmine.createSpy().and.returnValue(of(undefined)),
      create: jasmine.createSpy().and.returnValue(of({ id: 'saved', version: 1 })), update: jasmine.createSpy().and.returnValue(of({ id: 'review', version: 3 })),
      own: jasmine.createSpy().and.returnValue(of({ id: 'review', version: 2, rating: 4, text: 'Существующий отзыв', media: [{ id: 'old', kind: 'video', status: 'ready', url: '/old.mp4' }] })) };
    await TestBed.configureTestingModule({
      declarations: [ ReviewsUserComponent ], imports: [FormsModule],
      providers: [{ provide: VerifiedReviewsService, useValue: api }, { provide: NgbActiveModal, useValue: { close: jasmine.createSpy() } }]
    })
    .compileComponents();

    fixture = TestBed.createComponent(ReviewsUserComponent);
    component = fixture.componentInstance;
    component.eligibility = { canReview: true, mediaLimits: { maxPhotos: 5, maxVideos: 1, maxPhotoBytes: 1000, maxVideoBytes: 1000, maxVideoSeconds: 30 } };
    component.recordId = 'visit'; component.rating = 5; component.consent = true;
    spyOn(URL, 'createObjectURL').and.returnValue('blob:replacement');
    spyOn(URL, 'revokeObjectURL');
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
  function original(kind: 'photo' | 'video' = 'photo'): any { return { name: 'Прежний файл', kind, state: 'ready', progress: null, preview: '/old', media: { id: 'old', kind, status: 'ready', url: '/old' } }; }
  function input(name?: string): HTMLInputElement {
    const el = document.createElement('input'); el.type = 'file'; const data = new DataTransfer();
    if (name) data.items.add(new File(['abc'], name)); el.files = data.files; return el;
  }
  it('keeps the previous attachment when selection is cancelled', () => {
    const old = original(); component.attachments = [old]; component.replaceFile(input(), old);
    expect(component.attachments[0]).toBe(old); expect(api.initiateUpload).not.toHaveBeenCalled();
  });
  it('keeps the previous file on validation and server errors', () => {
    const old = original(); component.attachments = [old]; component.replaceFile(input('wrong.mp4'), old);
    expect(component.attachments[0]).toBe(old); expect(old.error).toContain('Прежний файл');
    component.replaceFile(input('valid.jpg'), old); upload.error({ status: 500 });
    expect(component.attachments[0]).toBe(old); expect(old.replacement).toBeUndefined(); expect(component.canSave).toBeTrue();
  });
  it('replaces at the photo limit only after the new file is ready', () => {
    component.attachments = Array.from({ length: 5 }, () => original()); const old = component.attachments[0];
    component.replaceFile(input('new.jpg'), old); expect(component.attachments[0]).toBe(old); expect(component.canSave).toBeFalse();
    expect(api.initiateUpload).toHaveBeenCalledWith('visit', 'photo', 'old');
    upload.next(new HttpResponse({ body: { id: 'new-ticket', kind: 'photo', status: 'ready', url: '/new.jpg' } }));
    expect(component.attachments.length).toBe(5); expect(component.attachments[0].name).toBe('new.jpg'); expect(component.canSave).toBeTrue();
  });
  it('keeps an old video when replacement processing rejects the candidate', () => {
    const old = original('video'); component.attachments = [old]; component.replaceFile(input('new.mp4'), old);
    upload.next(new HttpResponse({ body: { id: 'new-ticket', kind: 'video', status: 'rejected', reason: 'invalid_video' } }));
    expect(component.attachments[0]).toBe(old); expect(old.error).toContain('Прежний файл'); expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:replacement');
  });
  it('replaces an existing review video without deleting it before save', () => {
    component.eligibility.existingReviewId = 'review'; component.ngOnInit(); const old = component.attachments[0];
    component.replaceFile(input('new.mov'), old);
    upload.next(new HttpResponse({ body: { id: 'new-ticket', kind: 'video', status: 'ready', url: '/new.mp4' } }));
    expect(component.own?.id).toBe('review'); expect(component.attachments[0].media?.id).toBe('new-ticket');
    expect(api.removeDraft).not.toHaveBeenCalledWith('old');
  });
  it('releases an unsaved upload slot when the dialog is closed', () => {
    const old = original(); component.attachments = [old]; component.replaceFile(input('new.jpg'), old);
    upload.next(new HttpResponse({ body: { id: 'new-ticket', kind: 'photo', status: 'ready', url: '/new.jpg' } }));
    component.ngOnDestroy(); expect(api.removeDraft).toHaveBeenCalledWith('new-ticket');
  });
  it('keeps the successfully saved replacement when the dialog is destroyed', () => {
    const old = original(); component.attachments = [old]; component.replaceFile(input('new.jpg'), old);
    upload.next(new HttpResponse({ body: { id: 'new-ticket', kind: 'photo', status: 'ready', url: '/new.jpg' } }));
    component.save(); component.ngOnDestroy(); expect(api.removeDraft).not.toHaveBeenCalledWith('new-ticket');
  });
});
