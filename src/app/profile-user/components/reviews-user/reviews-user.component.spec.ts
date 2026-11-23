import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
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

  for (const amount of [50000, undefined]) {
    it(`offers only Done after publishing ${amount ? 'with' : 'without'} a coupon`, () => {
      api.create.and.returnValue(of({
        id: 'saved', version: 1, rewardAmountKopecks: amount,
        rewardExpiresAt: amount ? '2027-02-19T07:08:00Z' : undefined,
      }));
      component.text = 'Хороший визит';
      component.save();
      fixture.detectChanges();

      const dialog: HTMLElement = fixture.nativeElement;
      expect(dialog.querySelector('h2')?.textContent).toBe('Отзыв опубликован');
      expect(!!dialog.querySelector('.review-reward')).toBe(!!amount);
      if (amount) {
        expect(dialog.querySelector('.review-reward-title')?.textContent).toMatch(/Начислен купон 500\s*₽/);
        expect(dialog.querySelector('.review-reward-expiry')?.textContent).toMatch(/10:08\s+МСК/);
      }
      const actions = dialog.querySelectorAll<HTMLButtonElement>('button, a');
      expect(actions.length).toBe(1);
      expect(actions[0].textContent?.trim()).toBe('Готово');
      expect(document.activeElement).toBe(actions[0]);
      actions[0].click();
      expect(TestBed.inject(NgbActiveModal).close).toHaveBeenCalledOnceWith(true);
    });
  }
  it('shows both selectors only without media or after Change, without opening a picker or losing content', () => {
    expect(component.mediaChooserVisible).toBeTrue();
    const old = original(); component.attachments = [old]; fixture.detectChanges();
    expect(component.mediaChooserVisible).toBeFalse();
    const change = [...fixture.nativeElement.querySelectorAll('button')].find((b: any) => b.textContent.trim() === 'Изменить') as HTMLButtonElement;
    change.click(); fixture.detectChanges();
    expect(component.mediaChooserVisible).toBeTrue(); expect(api.initiateUpload).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Добавить фото'); expect(fixture.nativeElement.textContent).toContain('Добавить видео');
    expect(fixture.nativeElement.textContent).not.toContain('Повторить');
    component.cancelMediaEdit(); expect(component.attachments[0]).toBe(old); expect(component.mediaChooserVisible).toBeFalse();
    component.removeAttachment(old); expect(component.mediaChooserVisible).toBeTrue();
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
  it('replaces a ready video from an earlier draft through Change', () => {
    api.initiateUpload.and.returnValues(
      throwError(() => new HttpErrorResponse({ status: 409, error: {
        reason: 'media_limit', replaceableDraftId: 'previous-draft',
      } })),
      of({ id: 'new-ticket', kind: 'video', status: 'uploading' }),
    );
    component.text = 'Хороший визит';
    component.chooseFiles(input('video.mp4'), 'video');
    const failed = component.attachments[0];
    expect(failed.error).toContain('В черновике уже есть видео');
    expect(component.canSave).toBeFalse();

    component.editAttachment(failed);
    component.chooseFiles(input('video.mp4'), 'video');
    expect(api.initiateUpload).toHaveBeenCalledWith('visit', 'video', 'previous-draft');
    expect(api.removeDraft).not.toHaveBeenCalled();

    upload.next(new HttpResponse({ body: { id: 'new-ticket', kind: 'video', status: 'ready' } }));
    expect(api.removeDraft).toHaveBeenCalledOnceWith('previous-draft');
    expect(component.attachments[0].media?.id).toBe('new-ticket');
    expect(component.text).toBe('Хороший визит');
    expect(component.canSave).toBeTrue();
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
  it('changes video to photo through the revealed selector and hides selectors after success', () => {
    const old = original('video'); const other = original(); component.attachments = [old, other];
    component.editAttachment(old); component.chooseFiles(input('new.jpg'), 'photo');
    expect(api.initiateUpload).toHaveBeenCalledWith('visit', 'photo', 'old'); expect(component.attachments[0]).toBe(old);
    upload.next(new HttpResponse({body:{id:'new-ticket',kind:'photo',status:'ready'}}));
    expect(component.attachments[0].kind).toBe('photo'); expect(component.attachments[1]).toBe(other);
    expect(component.mediaChooserVisible).toBeFalse();
  });
  it('keeps other media and enforces target-kind limits when changing a photo into video', () => {
    const photo = original(); const video = original('video'); component.attachments = [photo,video];
    component.editAttachment(photo); component.chooseFiles(input('new.mp4'),'video');
    expect(api.initiateUpload).not.toHaveBeenCalled(); expect(component.attachments).toEqual([photo,video]);
    expect(photo.error).toContain('Прежний файл сохранён');
  });
  it('serializes initial multi-photo uploads instead of exhausting processing workers', () => {
    const one = new Subject<any>(), two = new Subject<any>(); api.upload.and.returnValues(one,two);
    const el = input('one.jpg'); const data = new DataTransfer(); data.items.add(new File(['abc'],'one.jpg')); data.items.add(new File(['def'],'two.jpg')); el.files=data.files;
    component.chooseFiles(el,'photo'); expect(api.upload).toHaveBeenCalledTimes(1); expect(component.attachments.length).toBe(2);
    one.next(new HttpResponse({body:{id:'one',kind:'photo',status:'ready'}})); one.complete();
    expect(api.upload).toHaveBeenCalledTimes(2); two.next(new HttpResponse({body:{id:'two',kind:'photo',status:'ready'}})); two.complete();
    expect(component.canSave).toBeTrue();
  });
  it('waits for failed candidate cleanup before allocating a replacement slot again', () => {
    const cleanup = new Subject<void>(); api.removeDraft.and.returnValue(cleanup);
    const old = original('video'); component.attachments=[old]; component.editAttachment(old); component.chooseFiles(input('bad.mp4'),'video');
    upload.error({status:500}); expect(component.attachments[0]).toBe(old);
    upload=new Subject(); api.upload.and.returnValue(upload); component.editAttachment(old); component.chooseFiles(input('good.mp4'),'video');
    expect(api.initiateUpload).toHaveBeenCalledTimes(1);
    cleanup.next(); cleanup.complete(); expect(api.initiateUpload).toHaveBeenCalledTimes(2);
  });
});
