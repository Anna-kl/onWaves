import { CommonModule, DOCUMENT, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, EventEmitter, Inject, Input, OnInit, Output, PLATFORM_ID, TemplateRef, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { CookieService } from 'ngx-cookie-service';
import { NgxMaskDirective } from 'ngx-mask';
import { firstValueFrom } from 'rxjs';
import { PostStatus } from 'src/app/DTO/enums/postStatus';
import { IViewAnswerPost } from 'src/app/DTO/views/posts/IViewAnswerPost';
import { ruPhoneMaskInput, ruPhoneOrNull } from 'src/helpers/common/phone';
import { ContestAction, ContestView, PostService } from 'src/services/posts.service';

@Component({
  standalone: true,
  selector: 'app-contest-participation',
  imports: [CommonModule, FormsModule, NgxMaskDirective],
  templateUrl: './contest-participation.component.html',
  styleUrls: ['./contest-participation.component.scss'],
})
export class ContestParticipationComponent implements OnInit {
  readonly phoneMaskInput = ruPhoneMaskInput;
  @Input({ required: true }) postId!: string;
  @Input() imageId?: string;
  @Input() showForm = true;
  @Input() externalLike = false;
  @Output() resolved = new EventEmitter<void>();
  @Output() published = new EventEmitter<IViewAnswerPost>();
  @ViewChild('contactForm') private contactForm!: TemplateRef<unknown>;
  contest: ContestView | null = null;
  masters: Array<{ id: string; name: string }> = [];
  masterId: string | null = null;
  serviceId: string | null = null;
  text = '';
  name = '';
  contact = '';
  allowFollowup = false;
  action: 'comment' | 'like' = 'comment';
  pending = false;
  requiresName = true;
  note = '';
  error = '';
  loaded = false;
  private modal?: NgbModalRef;
  private contestToken = '';
  private request?: { id: string; draft: string };

  constructor(private readonly api: PostService, private readonly cookies: CookieService, private readonly modals: NgbModal,
    private readonly lifetime: DestroyRef, @Inject(PLATFORM_ID) private readonly platform: object,
    @Inject(DOCUMENT) private readonly document: Document) {
    this.lifetime.onDestroy(() => this.modal?.dismiss());
  }

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platform)) return;
    this.contestToken = this.storedSession() ?? '';
    this.api.readContest(this.postId, this.contestToken, this.imageId).pipe(takeUntilDestroyed(this.lifetime)).subscribe({
      next: contest => {
        this.contest = contest;
        this.loaded = true;
        const masters = new Map<string, string>();
        for (const service of contest?.services ?? []) {
          if (service.masterId && service.masterName) masters.set(service.masterId, service.masterName);
        }
        this.masters = [...masters].map(([id, name]) => ({ id, name }))
          .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
        this.selectMaster(this.masters.length === 1 ? this.masters[0].id : null);
        this.resolved.emit();
      },
      error: () => {
        this.loaded = true;
        this.error = 'Не удалось загрузить условия. Обновите публикацию.';
        this.resolved.emit();
      },
    });
  }

  get modalVisible(): boolean { return !!this.modal; }

  get services(): ContestView['services'] {
    const services = this.contest?.services ?? [];
    return this.masters.length ? services.filter(service => service.masterId === this.masterId) : services;
  }

  selectMaster(masterId: string | null): void {
    this.masterId = masterId;
    const services = this.services;
    this.serviceId = services.length === 1 ? services[0].id : null;
    this.error = '';
  }

  get openStatus(): string {
    if (this.contest?.canParticipate) return '';
    return this.contest?.phase === 'scheduled' ? 'Приём откликов ещё не начался.' : 'Приём откликов закрыт.';
  }

  participate(): void {
    if (!this.text.trim()) this.text = 'Хочу на эту услугу!';
    if (this.serviceId) void this.begin('comment');
    else this.error = this.masters.length > 1 && !this.masterId
      ? 'Выберите мастера и услугу, чтобы участвовать.' : 'Выберите услугу, чтобы участвовать.';
  }

  async begin(action: 'comment' | 'like'): Promise<void> {
    if (!this.contest?.canParticipate || this.pending || this.modal) return;
    this.action = action;
    this.note = '';
    this.error = '';
    if (action === 'comment' && (!this.serviceId || !this.text.trim())) {
      this.error = 'Выберите услугу и введите комментарий.';
      return;
    }
    if (this.contestToken || this.cookies.get('auth-token-ocpio')) await this.send(false);
    else this.openForm(true);
  }

  async send(fromForm: boolean): Promise<void> {
    if (!this.contest?.canParticipate || this.pending) return;
    this.pending = true;
    this.error = '';
    const draft = {
      rulesVersion: this.contest.rulesVersion,
      serviceId: this.action === 'comment' ? this.serviceId : null,
      text: this.action === 'comment' ? this.text : null,
      name: fromForm && this.requiresName ? this.name : null, contact: fromForm ? ruPhoneOrNull(this.contact) : null,
      source: this.source(), allowFollowup: fromForm && this.action === 'comment' && this.allowFollowup,
      like: this.action === 'like' ? !this.contest.liked : null,
      imageId: this.imageId,
    };
    const fingerprint = JSON.stringify(draft);
    if (this.request?.draft !== fingerprint) this.request = { id: crypto.randomUUID(), draft: fingerprint };
    const action: ContestAction = { ...draft, requestId: this.request.id };
    try {
      if (!this.contestToken) this.saveSession((await firstValueFrom(this.api.startContest(this.postId)
        .pipe(takeUntilDestroyed(this.lifetime)))).token);
      const result = await firstValueFrom(this.api.sendContest(this.postId, this.contestToken, action)
        .pipe(takeUntilDestroyed(this.lifetime)));
      this.contest = { ...this.contest, liked: result.liked, likes: result.likes };
      if (result.comment) {
        const comment = result.comment;
        this.published.emit({ id: comment.id, text: comment.text, displayName: comment.name, dateCreated: new Date(comment.dateCreated),
          profile: null, parentId: this.postId, postStatus: PostStatus.Active, profileUserId: '' });
        this.text = '';
        this.note = 'Комментарий опубликован. Заявка принята.';
      } else {
        this.note = result.liked ? 'Лайк поставлен.' : 'Лайк снят.';
      }
      this.contact = '';
      this.allowFollowup = false;
      this.request = undefined;
      this.modal?.close();
    } catch (failure) {
      const response = failure as HttpErrorResponse;
      const reason = response.error?.reason;
      if (reason === 'contest_session_expired' || reason === 'contest_contact_locked') this.saveSession('');
      if (reason === 'contest_closed') this.contest = { ...this.contest, canParticipate: false };
      if (!fromForm && ['invalid_name', 'invalid_contact', 'contest_session_expired', 'contest_contact_locked'].includes(reason)) {
        this.openForm(reason !== 'invalid_contact' || !this.cookies.get('auth-token-ocpio'));
      } else {
        this.error = response.error?.message || 'Не удалось отправить отклик. Попробуйте ещё раз.';
      }
    } finally {
      this.pending = false;
    }
  }

  private openForm(requiresName: boolean): void {
    this.requiresName = requiresName;
    const modal = this.modals.open(this.contactForm, { centered: true, scrollable: true, ariaLabelledBy: 'contest-form-title' });
    this.modal = modal;
    void modal.result.then(() => { this.modal = undefined; }, () => { this.modal = undefined; });
  }

  private get storageKey(): string { return 'ow-contest-session:' + this.postId; }

  private storedSession(): string | null {
    try { return this.document.defaultView?.sessionStorage.getItem(this.storageKey) ?? null; } catch { return null; }
  }

  private saveSession(token: string): void {
    this.contestToken = token;
    try {
      const storage = this.document.defaultView?.sessionStorage;
      if (token) storage?.setItem(this.storageKey, token);
      else storage?.removeItem(this.storageKey);
    } catch { /* A restricted in-app browser can still use the current component session. */ }
  }

  private source(): 'vk' | 'telegram' | null {
    const referrer = this.document.referrer;
    const source = new URLSearchParams(this.document.defaultView?.location.search).get('utm_source')?.toLowerCase();
    if (source === 'vk' || /^https?:\/\/([\w-]+\.)?vk\.(com|ru)\//i.test(referrer)) return 'vk';
    if (source === 'telegram' || /^https?:\/\/(t\.me|telegram\.org)\//i.test(referrer)) return 'telegram';
    return null;
  }
}
