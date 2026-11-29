import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { Component, DestroyRef, ElementRef, Input, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { catchError, concatMap, filter, finalize, forkJoin, Observable, of, shareReplay, Subscription, switchMap, take, tap, timer } from 'rxjs';
import { v4 as uuidv4 } from 'uuid';
import { OwnReview, ReviewDraft, ReviewEligibility, ReviewMediaView, SavedReview } from 'src/app/DTO/views/rating/verified-review';
import { formatRub } from 'src/helpers/common/welcome-coupon';
import { reviewError, reviewReason, VerifiedReviewsService } from 'src/services/verified-reviews.service';

interface Attachment {
  name: string;
  kind: ReviewMediaView['kind'];
  state: ReviewMediaView['status'];
  preview?: string | null;
  file?: File;
  media?: ReviewMediaView;
  ticket?: ReviewMediaView;
  progress: number | null;
  error?: string;
  upload?: Subscription;
  replacement?: Attachment;
  replaces?: Attachment;
  replaceableDraftId?: string;
}

@Component({
  selector: 'app-reviews-user',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './reviews-user.component.html',
  styleUrls: ['./reviews-user.component.css'],
})
export class ReviewsUserComponent implements OnInit, OnDestroy {
  @Input() recordId!: string;
  @Input() eligibility!: ReviewEligibility;
  @Input() name = '';
  @Input() services: string[] = [];

  @ViewChild('doneButton') set doneButton(button: ElementRef<HTMLButtonElement> | undefined) {
    button?.nativeElement.focus();
  }

  readonly stars = [1, 2, 3, 4, 5];
  readonly money = formatRub;
  rating = 0;
  text = '';
  consent = false;
  attachments: Attachment[] = [];
  own: OwnReview | null = null;
  saved: SavedReview | null = null;
  busy = false;
  loading = false;
  confirmRemove = false;
  loadError = '';
  error = '';
  editingAttachment: Attachment | null = null;
  private readonly requestId = uuidv4();
  private attachmentsCommitted = false;
  private pendingUploads: Attachment[] = [];
  private uploading = false;
  private destroyed = false;
  private pendingCleanups = new Set<Observable<unknown>>();

  constructor(private api: VerifiedReviewsService, private modal: NgbActiveModal, private destroyRef: DestroyRef) {}

  ngOnInit(): void {
    const id = this.eligibility.existingReviewId;
    if (!id) return;
    this.loading = true;
    this.api.own(id).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading = false),
    ).subscribe({
      next: review => {
        if (review.deleted) {
          this.loadError = 'Этот отзыв уже удалён.';
          return;
        }
        this.own = review;
        this.rating = review.rating;
        this.text = review.text ?? '';
        this.consent = review.media.length > 0;
        this.attachments = review.media.map(media => ({
          name: media.kind === 'photo' ? 'Фото' : 'Видео',
          kind: media.kind,
          state: media.status,
          preview: media.thumbnailUrl || media.url,
          media,
          progress: null,
        }));
      },
      error: error => this.loadError = reviewError(error, 'Не удалось открыть отзыв. Попробуйте ещё раз.'),
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.pendingUploads = [];
    this.attachments.forEach(item => {
      this.cleanup(item);
      if (!this.attachmentsCommitted) {
        for (const draft of [item.ticket, item.replacement?.ticket]) {
          // Draft cleanup must finish after the modal is destroyed; published media has no draft ticket here.
          if (draft) this.api.removeDraft(draft.id).pipe(take(1)).subscribe({ error: () => {} });
        }
      }
    });
  }

  get canSave(): boolean {
    return !this.loading && !this.loadError && !this.own?.moderationReason && !this.busy && !this.confirmRemove
      && this.rating >= 1 && this.rating <= 5
      && (!!this.text.trim() || this.attachments.length > 0)
      && (!this.attachments.length || (this.consent && this.attachments.every(item => item.state === 'ready' && !item.replacement)));
  }

  get mediaChooserVisible(): boolean { return !this.attachments.length || !!this.editingAttachment; }

  editAttachment(item: Attachment): void {
    if (this.busy || item.replacement || item.state === 'uploading' || item.state === 'processing') return;
    this.editingAttachment = item;
  }

  cancelMediaEdit(): void { this.editingAttachment = null; }

  replaceFile(input: HTMLInputElement, previous: Attachment, kind = previous.kind): void {
    const file = input.files?.[0]; input.value = '';
    if (!file || this.busy || previous.replacement || previous.state === 'uploading' || previous.state === 'processing') return;
    const limits = this.eligibility.mediaLimits;
    if (!limits) return;
    const maximum = kind === 'photo' ? limits.maxPhotoBytes : limits.maxVideoBytes;
    const limit = kind === 'photo' ? limits.maxPhotos : limits.maxVideos;
    if (this.attachments.filter(item => item !== previous && item.kind === kind).length >= limit) {
      previous.error = kind === 'photo' ? 'Можно добавить до ' + limit + ' фото. Прежний файл сохранён.' : 'Можно добавить до ' + limit + ' видео. Прежний файл сохранён.';
      return;
    }
    const valid = (kind === 'photo' ? /\.(jpeg|jpg|png|webp)$/i : /\.(mp4|mov)$/i).test(file.name);
    if (!valid || file.size === 0 || file.size > maximum) {
      previous.error = 'Не удалось заменить: проверьте формат и размер. Прежний файл сохранён.';
      return;
    }
    previous.error = undefined;
    const candidate: Attachment = {
      name: file.name, kind, file, preview: URL.createObjectURL(file), state: 'uploading', progress: null,
      replaces: previous, replaceableDraftId: kind === previous.kind ? previous.replaceableDraftId : undefined,
    };
    previous.replacement = candidate;
    this.upload(candidate);
  }

  private failed(item: Attachment, message: string): void {
    item.state = 'rejected'; item.error = message;
    if (item.replaces) {
      const previous = item.replaces;
      if (previous.replacement === item) { previous.replacement = undefined; previous.error = 'Не удалось заменить файл. Прежний файл сохранён. ' + message; }
      if (this.editingAttachment === previous) this.editingAttachment = null;
      this.discard(item);
    }
  }

  private discard(item: Attachment): void {
    this.cleanup(item);
    if (item.ticket) this.releaseDraft(item.ticket.id);
  }

  private releaseDraft(id: string): void {
    const request: Observable<unknown> = this.api.removeDraft(id).pipe(take(1), catchError(() => of(null)),
      finalize(() => this.pendingCleanups.delete(request)), shareReplay({ bufferSize: 1, refCount: false }));
    this.pendingCleanups.add(request);
    request.subscribe();
  }

  chooseFiles(input: HTMLInputElement, kind: Attachment['kind']): void {
    if (this.editingAttachment) { this.replaceFile(input, this.editingAttachment, kind); return; }
    const limits = this.eligibility.mediaLimits;
    if (!limits || !input.files?.length || this.busy) return;
    const files = Array.from(input.files);
    input.value = '';
    this.error = '';
    const limit = kind === 'photo' ? limits.maxPhotos : limits.maxVideos;
    const maximumBytes = kind === 'photo' ? limits.maxPhotoBytes : limits.maxVideoBytes;
    if (this.attachments.filter(item => item.kind === kind).length + files.length > limit) {
      this.error = kind === 'photo' ? 'Можно добавить до ' + limit + ' фото.' : 'Можно добавить до ' + limit + ' видео.';
      return;
    }
    for (const file of files) {
      const valid = (kind === 'photo' ? /\.(jpeg|jpg|png|webp)$/i : /\.(mp4|mov)$/i).test(file.name);
      if (!valid || file.size > maximumBytes || file.size === 0) {
        this.error = kind === 'photo'
          ? 'Поддерживаются JPEG, PNG и WebP. Проверьте формат и размер фото.'
          : 'Поддерживаются MP4 и MOV. Проверьте формат и размер видео.';
        continue;
      }
      const item: Attachment = {
        name: file.name, file, kind, state: 'uploading', preview: URL.createObjectURL(file), progress: null,
      };
      this.attachments.push(item);
      this.upload(item);
    }
  }

  upload(item: Attachment): void {
    if (!item.file || this.busy) return;
    item.state = 'uploading';
    item.error = undefined;
    item.progress = null;
    item.upload?.unsubscribe();
    this.pendingUploads.push(item);
    this.startNextUpload();
  }

  private startNextUpload(): void {
    if (this.destroyed || this.uploading) return;
    const item = this.pendingUploads.shift();
    if (!item?.file) return;
    this.uploading = true;
    const file = item.file;
    if (item.media?.status === 'rejected') {
      item.ticket = undefined;
      item.media = undefined;
    }
    // A failed/previous draft still occupies its server slot until DELETE has completed.
    const cleanup$: Observable<unknown> = this.pendingCleanups.size ? forkJoin([...this.pendingCleanups]) : of(null);
    const replaceMediaId = item.replaces?.media?.id ?? item.replaces?.ticket?.id ?? item.replaceableDraftId;
    const ticket$: Observable<ReviewMediaView> = cleanup$.pipe(switchMap(() => item.ticket ? of(item.ticket)
      : this.api.initiateUpload(this.recordId, item.kind, replaceMediaId)));
    item.upload = ticket$.pipe(
      tap(ticket => item.ticket = ticket),
      switchMap(ticket => this.api.upload(ticket, file)),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.uploading = false; this.startNextUpload(); }),
    ).subscribe({
      next: event => {
        if (event.type === HttpEventType.UploadProgress) {
          item.progress = event.total ? Math.round(100 * event.loaded / event.total) : null;
          if (item.progress === 100) item.state = 'processing';
        }
        if (event.type === HttpEventType.Response && event.body) {
          if (event.body.status === 'processing') this.waitForMedia(item, event.body.id);
          else this.acceptMedia(item, event.body);
        }
      },
      error: error => {
        if (error instanceof HttpErrorResponse && error.status === 409 && error.error?.reason === 'media_limit'
          && item.kind === 'video' && !item.replaces && !item.ticket && typeof error.error.replaceableDraftId === 'string') {
          item.replaceableDraftId = error.error.replaceableDraftId;
          this.failed(item, 'В черновике уже есть видео. Нажмите «Изменить» и выберите видео заново, чтобы заменить его.');
          return;
        }
        if (error?.status === 409 && item.ticket) {
          this.waitForMedia(item, item.ticket.id);
          return;
        }
        this.failed(item, reviewError(error, 'Не удалось загрузить файл. Нажмите «Изменить» и выберите файл заново.'));
      },
    });
  }

  private acceptMedia(item: Attachment, media: ReviewMediaView): void {
    item.media = media;
    item.state = media.status;
    if (media.status === 'rejected') { this.failed(item, reviewReason(media.reason) || 'Не удалось обработать файл. Попробуйте выбрать другой.'); return; }
    if (media.status === 'ready' && item.replaces) {
      const previous = item.replaces;
      const index = this.attachments.indexOf(previous);
      if (index < 0 || previous.replacement !== item) { this.discard(item); return; }
      previous.replacement = undefined; item.replaces = undefined;
      const replacedDraftId = item.replaceableDraftId;
      item.replaceableDraftId = undefined;
      this.attachments = this.attachments.map((attachment, i) => i === index ? item : attachment);
      if (this.editingAttachment === previous) this.editingAttachment = null;
      this.discard(previous);
      if (replacedDraftId && replacedDraftId === previous.replaceableDraftId) {
        this.releaseDraft(replacedDraftId);
      }
    }
  }

  private waitForMedia(item: Attachment, id: string): void {
    item.state = 'processing';
    const checks: Observable<ReviewMediaView> = timer(0, 2000).pipe(
      take(30),
      concatMap(() => this.api.mediaState(id)),
      filter(media => media.status !== 'processing'),
      take(1),
    );
    item.upload = checks.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: media => {
        if (media.status === 'uploading') {
          this.failed(item, 'Загрузка прервалась. Нажмите «Изменить» и выберите файл заново.');
          return;
        }
        this.acceptMedia(item, media);
      },
      error: () => {
        this.failed(item, 'Не удалось проверить файл. Нажмите «Изменить» и выберите файл заново.');
      },
      complete: () => {
        if (item.state !== 'processing') return;
        this.failed(item, 'Обработка занимает больше времени. Нажмите «Изменить» и выберите файл заново.');
      },
    });
  }

  removeAttachment(item: Attachment): void {
    if (this.editingAttachment === item) this.editingAttachment = null;
    this.pendingUploads = this.pendingUploads.filter(pending => pending !== item && pending !== item.replacement);
    this.cleanup(item);
    this.attachments = this.attachments.filter(attachment => attachment !== item);
    if (item.ticket) {
      this.api.removeDraft(item.ticket.id).pipe(take(1)).subscribe({
        error: error => this.error = reviewError(error, 'Не удалось очистить черновик вложения.'),
      });
    }
  }

  save(): void {
    if (!this.canSave) return;
    const draft: ReviewDraft = {
      rating: this.rating,
      text: this.text.trim(),
      mediaIds: this.attachments.flatMap(item => item.media ? [item.media.id] : []),
      acceptMediaTerms: this.consent,
    };
    this.busy = true;
    this.error = '';
    if (this.own) {
      this.api.update(this.own.id, this.own.version, draft).pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.busy = false),
      ).subscribe({
        next: () => { this.attachmentsCommitted = true; this.modal.close(true); },
        error: error => this.error = reviewError(error, 'Не удалось сохранить отзыв. Попробуйте ещё раз.'),
      });
      return;
    }
    this.api.create(this.recordId, draft, this.eligibility.termsVersion ?? null, this.requestId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy = false),
    ).subscribe({
      next: result => {
        if (!result?.id) {
          this.error = 'Сервер не подтвердил публикацию. Повторите отправку.';
          return;
        }
        this.attachmentsCommitted = true;
        this.saved = result;
      },
      error: error => this.error = reviewError(error, 'Не удалось опубликовать отзыв. Попробуйте ещё раз.'),
    });
  }

  delete(): void {
    if (!this.own || this.busy) return;
    this.busy = true;
    this.error = '';
    this.api.remove(this.own.id, this.own.version).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy = false),
    ).subscribe({
      next: () => this.modal.close(true),
      error: error => this.error = reviewError(error, 'Не удалось удалить отзыв. Попробуйте ещё раз.'),
    });
  }

  close(): void {
    this.modal.close(!!this.saved);
  }

  megabytes(bytes: number): number {
    return Math.round(bytes / (1024 * 1024));
  }

  private cleanup(item: Attachment): void {
    if (item.replacement) this.cleanup(item.replacement);
    item.upload?.unsubscribe();
    if (item.file && item.preview) URL.revokeObjectURL(item.preview);
  }
}
