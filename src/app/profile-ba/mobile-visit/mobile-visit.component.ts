import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, Inject, OnInit, PLATFORM_ID } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { combineLatest, forkJoin, Observable } from 'rxjs';
import { ModalRegisterComponent } from '../../components/modals/register-profile/modal-register/modal-register.component';
import { UserType } from '../../DTO/classes/profiles/profile-user.model';
import { IResponse } from '../../DTO/classes/IResponse';
import { LoginService } from '../../auth/login.service';
import { RecordService } from '../../../services/record.service';
import { ProfileService } from '../../../services/profile.service';
import { MobileVisitDraft, MobileVisitListItem, MobileVisitPoint, MobileVisitQuote, MobileVisitRequest, MobileVisitTimeDraft } from './mobile-visit.models';

import { WorkLocationType } from '../../DTO/enums/workLocationType';

const emptyTime = (): MobileVisitTimeDraft => ({ date: '', start: '', readyBy: '' });
const emptyDraft = (): MobileVisitDraft => ({
  id: '', location: { city: '', street: '', house: '', apartment: '', comment: '' }, times: [emptyTime()],
});

@Component({
  selector: 'app-mobile-visit',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  providers: [RecordService],
  templateUrl: './mobile-visit.component.html',
  styleUrls: ['./mobile-visit.component.scss'],
})
export class MobileVisitComponent implements OnInit {
  readonly statuses: Record<string, string> = {
    AwaitingMaster: 'Ждём ответа мастера', AwaitingClient: 'Ждём выбора клиентки', Booked: 'Запись согласована',
    Declined: 'Запрос закрыт', Withdrawn: 'Запрос отозван', Expired: 'Время вариантов прошло', Canceled: 'Запись отменена',
  };
  readonly actions: Record<string, string> = {
    Requested: 'Отправлен запрос', Countered: 'Мастер предложил варианты', Booked: 'Подтверждена запись',
    Declined: 'Отказ', Withdrawn: 'Отзыв', Expired: 'Варианты истекли',
  };
  form = false;
  slug = '';
  serviceId = '';
  requestId = '';
  actorId = '';
  quote?: MobileVisitQuote;
  request?: MobileVisitRequest;
  list: MobileVisitListItem[] = [];
  draft = emptyDraft();
  counter: MobileVisitTimeDraft[] | null = null;
  amount: number | null = null;
  priceReason = '';
  before = 0;
  after = 0;
  selected = '';
  closeAction: 'decline' | 'withdraw' | null = null;
  closeReason = '';
  loading = false;
  saving = false;
  error = '';
  signedInAsMaster = false;
  private stateKey = '';
  private get browser(): boolean { return isPlatformBrowser(this.platform); }
  private get draftKey(): string { return `onwaves.mobile-visit.${this.serviceId}`; }

  constructor(private readonly route: ActivatedRoute, private readonly router: Router, private readonly login: LoginService,
    private readonly api: RecordService, private readonly profiles: ProfileService, private readonly modal: NgbModal,
    private readonly destroy: DestroyRef, @Inject(PLATFORM_ID) private platform: object) {}

  ngOnInit(): void {
    this.form = !!this.route.snapshot.data['visitForm'];
    if (!this.browser) return;
    combineLatest([this.route.paramMap, this.route.queryParamMap, this.login.mainCategoriesProfile$])
      .pipe(takeUntilDestroyed(this.destroy)).subscribe(([params, query, account]) => {
        this.slug = params.get('id') ?? '';
        this.requestId = params.get('requestId') ?? '';
        this.serviceId = params.get('serviceId') ?? '';
        const preferred = query.get('profileId');
        const profile = preferred && account?.token
          ? [account.profile, ...this.login.allProfiles$.value].find(item => item?.id === preferred)
          : account?.profile;
        this.actorId = profile?.id || '';
        this.signedInAsMaster = profile?.userType === UserType.Business;
        const key = this.form ? `form:${this.slug}:${this.serviceId}` : `${this.requestId}:${this.actorId}`;
        if (key !== this.stateKey) {
          this.stateKey = key;
          this.load();
        }
        this.resumeAfterSignIn();
      });
  }

  load(): void {
    this.error = '';
    this.loading = true;
    if (this.form) {
      this.restoreDraft();
      forkJoin({ quote: this.api.mobileVisitQuote(this.serviceId), master: this.profiles.translateLink(this.slug) })
        .pipe(takeUntilDestroyed(this.destroy)).subscribe({
          next: ({ quote, master }) => {
            this.loading = false;
            if (quote.code !== 200 || quote.data.masterId !== master.data) {
              this.error = 'Согласование этой услуги сейчас недоступно.';
              return;
            }
            this.quote = quote.data as MobileVisitQuote;
            if (this.fixedQuote) {
              const points = this.quote.points ?? [];
              const selected = this.draft.location.workLocationId || this.route.snapshot.queryParamMap.get('point');
              this.draft.location.workLocationId = points.find(point => point.workLocationId === selected)?.workLocationId
                ?? (points.length === 1 ? points[0].workLocationId : undefined);
            } else {
              this.draft.location.city ||= this.quote.city ?? '';
            }
            this.resumeAfterSignIn();
          },
          error: () => this.failed(),
        });
      return;
    }
    if (!this.actorId) {
      this.loading = false;
      this.request = undefined;
      this.list = [];
      return;
    }
    const key = this.stateKey;
    this.api.mobileVisitRequests(this.actorId, this.requestId).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: response => {
        if (key !== this.stateKey) return;
        this.loading = false;
        if (response.code !== 200) { this.error = response.message || 'Запрос недоступен.'; return; }
        if (this.requestId) {
          this.request = response.data as MobileVisitRequest;
          if (!this.request.times.some(option => option.id === this.selected && !option.past && !option.busy)) this.selected = '';
        } else {
          this.list = response.data.items as MobileVisitListItem[];
        }
      },
      error: () => { if (key === this.stateKey) this.failed(); },
    });
  }

  submit(): void {
    if (!this.quote || this.saving) return;
    const problem = this.validate(this.draft.times, this.quote.duration, this.quote.offsetMinutes);
    if (problem) {
      this.error = problem;
      return;
    }
    const address = this.draft.location;
    if (this.fixedQuote ? !this.quote.points?.some(point => point.workLocationId === address.workLocationId)
      : !address.city.trim() || !address.street.trim() || !address.house.trim()) {
      this.error = this.fixedQuote ? 'Выберите точку приёма.' : 'Заполните город, улицу и дом.';
      return;
    }
    if (this.signedInAsMaster) {
      this.error = 'Переключитесь на личный профиль, чтобы отправить запрос.';
      return;
    }
    this.draft.id ||= crypto.randomUUID();
    if (!this.actorId) {
      this.draft.authQuote = {
        amount: this.quote.amount, duration: this.quote.duration, expiresAt: Date.now() + 15 * 60_000,
        pointId: this.fixedQuote ? this.draft.location.workLocationId : undefined,
      };
      this.rememberDraft();
      this.signIn();
      return;
    }
    delete this.draft.authQuote;
    this.rememberDraft();
    this.run(this.api.createMobileVisit(this.actorId, {
      ...this.draft, serviceId: this.quote.serviceId, quotedAmount: this.quote.amount, duration: this.quote.duration,
    }), row => {
      try { sessionStorage.removeItem(this.draftKey); } catch { /* Хранилище необязательно. */ }
      void this.router.navigate(['/mobile-visit-requests', row.id], { queryParams: { profileId: this.actorId } });
    });
  }

  private resumeAfterSignIn(): void {
    const saved = this.draft.authQuote;
    if (!saved || !this.actorId || this.signedInAsMaster || !this.quote || this.loading) return;
    delete this.draft.authQuote;
    this.rememberDraft();
    if (saved.expiresAt < Date.now()) return;
    const pointChanged = this.fixedQuote && saved.pointId !== this.draft.location.workLocationId;
    if (saved.amount !== this.quote.amount || saved.duration !== this.quote.duration || pointChanged) {
      this.error = 'Условия услуги изменились. Сверьте цену, длительность и место перед отправкой.';
      return;
    }
    this.submit();
  }

  accept(): void {
    if (!this.request || !this.selected) return;
    this.change('accept', {
      revision: this.request.revision, timeId: this.selected, amount: this.request.amount,
      beforeMinutes: this.before, afterMinutes: this.after,
    });
  }

  openCounter(): void {
    if (!this.request) return;
    this.counter = this.request.requestedTimes.filter(option => this.wall(option.date, option.start, this.request!.offsetMinutes) > Date.now())
      .map(option => ({ date: option.date, start: option.start.slice(0, 5) }));
    if (!this.counter.length) this.counter = [emptyTime()];
    this.amount = this.request.originalAmount;
    this.priceReason = '';
  }

  preferredReadyBy(date: string): string | undefined {
    return this.request?.requestedTimes.flatMap(option =>
      option.date === date && option.readyBy ? [option.readyBy.slice(0, 5)] : []).sort()[0];
  }

  counterSubmit(): void {
    if (!this.request || !this.counter) return;
    const error = this.validate(this.counter, this.request.duration, this.request.offsetMinutes, false);
    if (error || this.amount === null || (this.amount !== this.request.originalAmount && !this.priceReason.trim())) {
      this.error = error || 'Укажите окончательную цену и причину её изменения.';
      return;
    }
    this.change('counter', { revision: this.request.revision, times: this.counter, amount: this.amount,
      priceReason: this.priceReason, beforeMinutes: this.before, afterMinutes: this.after });
  }

  closeRequest(): void {
    if (!this.request || !this.closeAction) return;
    this.change(this.closeAction, { revision: this.request.revision, reason: this.closeReason });
  }

  get fixedQuote(): boolean { return this.quote?.locationType === WorkLocationType.Fixed; }
  get fixedRequest(): boolean { return this.request?.location.locationType === WorkLocationType.Fixed; }

  pointLabel(point: Omit<MobileVisitPoint, 'workLocationId'>): string {
    return [point.title, point.city, point.street, point.house, point.apartment].filter(Boolean).join(', ');
  }

  get isMaster(): boolean { return this.request?.masterId === this.actorId; }
  get calendarDate(): string | null { return this.route.snapshot.queryParamMap.get('calendarDate'); }
  get chosen() { return this.request?.times.find(option => option.id === this.request?.acceptedTimeId); }
  status(status: string): string {
    if (this.isMaster && status === 'AwaitingMaster') return 'Нужен ваш ответ';
    if (!this.isMaster && status === 'AwaitingClient') return 'Выберите время';
    if (status === 'Booked' && !this.fixedRequest) return 'Выезд согласован';
    return this.statuses[status] ?? status;
  }

  allows(action: string): boolean { return !!this.request?.allowedActions.includes(action); }

  signIn(): void { this.modal.open(ModalRegisterComponent); }
  addTime(items: MobileVisitTimeDraft[]): void {
    if (items.length < 3) items.push(emptyTime());
    this.rememberDraft();
  }
  removeTime(items: MobileVisitTimeDraft[], i: number): void {
    if (items.length > 1) items.splice(i, 1);
    this.rememberDraft();
  }
  endTime(start: string, duration: number): string {
    if (!start) return '';
    const [hour, minute] = start.split(':').map(Number);
    const end = hour * 60 + minute + duration;
    return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
  }
  zone(offset: number): string {
    return `UTC${offset >= 0 ? '+' : '−'}${Math.floor(Math.abs(offset) / 60)}:${String(Math.abs(offset) % 60).padStart(2, '0')}`;
  }
  noteDay(date: string): string { return date.split('-').reverse().join('.'); }
  trackTime(_index: number, time: MobileVisitTimeDraft): MobileVisitTimeDraft { return time; }

  rememberDraft(): void {
    if (!this.browser || !this.form) return;
    try { sessionStorage.setItem(this.draftKey, JSON.stringify(this.draft)); } catch { /* Черновик остаётся в форме. */ }
  }

  private restoreDraft(): void {
    try {
      const saved = sessionStorage.getItem(this.draftKey);
      this.draft = saved ? JSON.parse(saved) as MobileVisitDraft : emptyDraft();
    } catch { this.draft = emptyDraft(); }
  }

  private change(action: 'accept' | 'counter' | 'decline' | 'withdraw', body: object): void {
    if (!this.request) return;
    this.run(this.api.changeMobileVisit(this.actorId, this.request.id, action, body), row => {
      this.request = row;
      this.selected = '';
      this.counter = null;
      this.closeAction = null;
      this.closeReason = '';
    }, true);
  }

  private run(call: Observable<IResponse>, success: (row: MobileVisitRequest) => void, refresh = false): void {
    if (this.saving) return;
    this.saving = true;
    this.error = '';
    call.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: response => {
        this.saving = false;
        if (response.code === 200) success(response.data as MobileVisitRequest);
        else {
          if (refresh && response.code === 409) {
            const current = response.data?.request ?? response.data;
            if (current?.revision) {
              this.request = current as MobileVisitRequest;
              if (!this.request.times.some(option => option.id === this.selected && !option.past && !option.busy)) this.selected = '';
            }
          }
          this.error = response.message || 'Не удалось сохранить. Повторите попытку.';
        }
      },
      error: () => this.failed(),
    });
  }

  private failed(): void {
    this.loading = false;
    this.saving = false;
    this.error = 'Связь прервалась. Проверьте соединение и повторите.';
  }
  private wall(date: string, start: string, offset: number): number {
    return Date.parse(`${date}T${start.slice(0, 5)}:00Z`) - offset * 60000;
  }
  private validate(times: MobileVisitTimeDraft[], duration: number, offset: number, checkReadyBy = true): string {
    const distinct = new Set(times.map(time => `${time.date}T${time.start}`));
    if (distinct.size !== times.length) return 'Уберите повторяющиеся варианты.';
    for (const time of times) {
      if (!time.date || !time.start || this.wall(time.date, time.start, offset) <= Date.now()) return 'Укажите будущие дату и время.';
      const end = this.endTime(time.start, duration);
      if (end > '24:00') return 'Услуга должна закончиться в день начала.';
      if (checkReadyBy && time.readyBy && end > time.readyBy) return 'Услуга должна закончиться до указанного срока.';
    }
    return '';
  }
}
