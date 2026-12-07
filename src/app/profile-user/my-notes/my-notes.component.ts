import {Component, DestroyRef, OnInit, TemplateRef, ViewChild} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {RecordService} from "../../../services/record.service";
import {ActivatedRoute, Route, Router} from "@angular/router";
import {IViewRecordUser} from "../../DTO/views/records/IViewRecordUser";
import {DomSanitizer} from "@angular/platform-browser";
import {ISendRecord} from "../../DTO/requests/ISendRecord";
import {RecordStatus} from "../../DTO/enums/recordStatus";
import {NgbModal, NgbModalRef} from "@ng-bootstrap/ng-bootstrap";
import {ReviewsUserComponent} from "../components/reviews-user/reviews-user.component";
import {UTCToLocale, toConstantTime} from "../../../helpers/dateUtils/dateUtils";
import {getHours, getMinutes} from "../../../helpers/common/timeHelpers";
import {getAddressProfile} from "../../../helpers/common/address";
import {resolveAvatarUrl} from "../../../helpers/common/avatar1";
import {IViewBusinessProfile} from "../../DTO/views/business/IViewBussinessProfile";
import {PaymentMethodType} from "../../DTO/enums/paymentMethodType";
import {Observable, catchError, forkJoin, map, of, switchMap, tap} from "rxjs";
import {stringToTime} from "../../../helpers/dateUtils/dateUtils";

import { formatRecordedServicePrice, formatRecordedVisitPrice } from 'src/helpers/common/price.helpers';
import { formatAmount, formatRub } from 'src/helpers/common/welcome-coupon';
import { canCancelRecord, getColorLine, getStatusDone } from 'src/helpers/constant/notes';
import { ReviewEligibility } from 'src/app/DTO/views/rating/verified-review';
import { reviewError, VerifiedReviewsService } from 'src/services/verified-reviews.service';
import { ScheduleService } from 'src/services/schedule.service';
import { IChooseDayOfCalendar } from '../../DTO/views/calendar/IChooseDayOfCalendar';
import { IFreeSlotSchedule } from '../../DTO/views/schedule/IFreeSlotSchedule';
import { IPendingReschedule } from '../../DTO/views/records/IPendingReschedule';
import { toCalendarDate } from '../../profile-ba/helpers/booking-date';
import { formatDateTimeForApi, toHoursMinutesString } from '../../../helpers/dateUtils/dateUtils';
import { ActiveMobileVisitItem } from '../../profile-ba/mobile-visit/mobile-visit.models';

type NoteRow = { key: string; record: IViewRecordUser; request?: never }
  | { key: string; request: ActiveMobileVisitItem; record?: never };

interface ReviewState {
  loading: boolean;
  eligibility?: ReviewEligibility;
  error?: string;
  attendanceRequested?: boolean;
}


@Component({
  selector: 'app-my-notes',
  templateUrl: './my-notes.component.html',
  styleUrls: ['./my-notes.component.css'],
  providers: [RecordService, ScheduleService]
})
export class MyNotesComponent implements OnInit {

  id!: string | null;
  get requestedRecordId(): string | null { return this.route.snapshot.queryParamMap.get('recordId'); }
  notes$: Observable<NoteRow[] | null> | null = null;
  recordsLoadError = '';
  requestsLoadError = '';
  reviewActions: { [recordId: string]: ReviewState | undefined } = {};
  cancelError: Record<string, string | undefined> = {};
  protected readonly canCancelRecord = canCancelRecord;
  sale: number = 0;
  @ViewChild('rescheduleModal') rescheduleModal!: TemplateRef<unknown>;
  rescheduleRecord: IViewRecordUser | null = null;
  rescheduleDay: IChooseDayOfCalendar | null = null;
  rescheduleSlots: IFreeSlotSchedule[] = [];
  rescheduleChoice: IFreeSlotSchedule | null = null;
  rescheduleSaving = false;
  rescheduleError = '';
  rescheduleSlotsError = '';
  private rescheduleModalRef: NgbModalRef | null = null;
  private rescheduleLoad = 0;

  constructor(private _apiRecords: RecordService,
              private route: ActivatedRoute,
              private _modal: NgbModal,
              private _router: Router,
              private sanitizer: DomSanitizer,
              private reviews: VerifiedReviewsService,
              private slotsApi: ScheduleService,
              private destroyRef: DestroyRef) {
  }

  public async getListRecords(){
    this.recordsLoadError = '';
    this.requestsLoadError = '';
    const records = this._apiRecords.getUserRecords(this.id!, formatDateTimeForApi()).pipe(
      switchMap(records => {
        const checks = (records ?? []).filter(record => this.canCheckReview(record)).map(record => this.reviewState(record));
        return (checks.length ? forkJoin(checks) : of([])).pipe(map(() => records));
      }),
      catchError(error => {
        this.recordsLoadError = error?.status === 401
          ? 'Войдите, чтобы посмотреть свои записи.'
          : error?.status === 403
            ? 'Эти записи доступны владельцу профиля.'
            : 'Не удалось загрузить записи.';
        return of(null);
      }),
    );
    this.notes$ = this._apiRecords.activeMobileVisitRequests(this.id!).pipe(
      map(response => {
        if (response.code !== 200 || !Array.isArray(response.data?.items)) {
          throw new Error('Failed to load active visit requests');
        }
        return (response.data.items as ActiveMobileVisitItem[]).filter(request =>
          request.status === 'AwaitingMaster' || request.status === 'AwaitingClient');
      }),
      catchError(() => {
        this.requestsLoadError = 'Не удалось загрузить заявки на согласование.';
        return of([] as ActiveMobileVisitItem[]);
      }),
      // Read bookings after requests so a just-confirmed visit is visible in the same refresh.
      switchMap(requests => records.pipe(map(bookings => {
        if (bookings === null && requests.length === 0) return null;
        const linked = new Set((bookings ?? []).map(record => record.negotiationRequestId));
        const rows: NoteRow[] = requests.filter(request => !linked.has(request.id))
          .map(request => ({ key: 'request-' + request.id, request }));
        rows.push(...(bookings ?? []).map(record => ({ key: 'record-' + record.id, record })));
        return rows;
      }))),
    );
  }

  trackNote(_index: number, row: NoteRow): string {
    return row.key;
  }

  getStatus(item: IViewRecordUser){
        switch (item.status){

          case RecordStatus.Confirm: {
            return "Ждём встречи";
          }
          case RecordStatus.Success: {
            return "Выполнено";

          }
          case RecordStatus.Created: {
            return "Не подтверждено";
          }
          case RecordStatus.Canceled: {
            return  "Отменено";
          }
         case RecordStatus.Pending: {
          return "В процессе";
          }
        case RecordStatus.InWork: {
          return "В работе";
          }
        }

  }
  async ngOnInit(): Promise<void> {
    this.id = this.route.snapshot.paramMap.get('id');
    if (this.id) {
      await this.getListRecords();
      
    }
  }

  canAskReschedule(record: IViewRecordUser): boolean {
    return record.duration > 0
      && (record.status === RecordStatus.Created || record.status === RecordStatus.Confirm);
  }

  pendingWhen(pending: IPendingReschedule | null | undefined): string {
    if (!pending?.proposed?.date || !pending.proposed.start) {
      return '';
    }
    const [year, month, day] = pending.proposed.date.split('-').map(Number);
    const [hour, minute] = pending.proposed.start.split(':').map(Number);
    const when = new Date(year, (month || 1) - 1, day || 1, hour || 0, minute || 0);
    return when.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  }

  reschedulePointId(record: IViewRecordUser | null): string | null {
    if (!record) {
      return null;
    }
    return record.schedulePointId ?? record.location?.workLocationId ?? null;
  }

  openReschedule(record: IViewRecordUser): void {
    if (!this.canAskReschedule(record) || !this.id) {
      return;
    }
    this.rescheduleRecord = record;
    this.rescheduleDay = null;
    this.rescheduleSlots = [];
    this.rescheduleChoice = null;
    this.rescheduleError = '';
    this.rescheduleSlotsError = '';
    this.rescheduleSaving = false;
    this.rescheduleModalRef = this._modal.open(this.rescheduleModal, {
      centered: true,
      scrollable: true,
      backdrop: true,
      windowClass: 'reschedule-window',
    });
    this.rescheduleModalRef.result.then(() => this.clearReschedule(), () => this.clearReschedule());
  }

  closeReschedule(): void {
    this.rescheduleModalRef?.dismiss();
  }

  onRescheduleDate(day: IChooseDayOfCalendar): void {
    const changed = (day?.dayId ?? '') !== (this.rescheduleDay?.dayId ?? '');
    this.rescheduleDay = day;
    this.rescheduleError = '';
    if (changed) {
      this.rescheduleChoice = null;
      this.loadRescheduleSlots(day);
    }
  }

  chooseRescheduleSlot(slot: IFreeSlotSchedule): void {
    this.rescheduleSlots = this.rescheduleSlots.map(item => ({ ...item, isChoose: item.start === slot.start }));
    this.rescheduleChoice = { ...slot, isChoose: true };
    this.rescheduleError = '';
  }

  submitReschedule(): void {
    const record = this.rescheduleRecord;
    const choice = this.rescheduleChoice;
    const dayId = this.rescheduleDay?.dayId;
    if (!record || !choice?.start || !dayId || !this.id || this.rescheduleSaving) {
      this.rescheduleError = 'Выберите день и свободное время';
      return;
    }
    const clock = String(choice.start);
    const start = clock.length === 5 ? `${clock}:00` : clock;
    this.rescheduleSaving = true;
    this.rescheduleError = '';
    this._apiRecords.createRescheduleRequest(this.id, {
      recordId: record.id,
      dayId,
      start,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        this.rescheduleSaving = false;
        if (result.code !== 200) {
          this.rescheduleError = result.message || 'Не удалось отправить просьбу';
          return;
        }
        record.pendingReschedule = result.data as IPendingReschedule;
        this.rescheduleModalRef?.close();
      },
      error: () => {
        this.rescheduleSaving = false;
        this.rescheduleError = 'Не удалось отправить просьбу — повторите';
      },
    });
  }

  keepCurrentTime(record: IViewRecordUser): void {
    const requestId = record.pendingReschedule?.requestId;
    if (!this.id || !requestId) {
      return;
    }
    this._apiRecords.cancelRescheduleRequest(this.id, requestId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (result.code === 200) {
          record.pendingReschedule = null;
        }
      });
  }

  private loadRescheduleSlots(day: IChooseDayOfCalendar): void {
    const record = this.rescheduleRecord;
    const masterId = record?.businessProfile?.id;
    if (!record || !masterId || !day?.date || record.duration <= 0) {
      this.rescheduleSlots = [];
      return;
    }
    const isoDay = toCalendarDate(day.date);
    const token = ++this.rescheduleLoad;
    this.rescheduleSlotsError = '';
    this.slotsApi.getFreeSlotDetailed(
      masterId,
      record.duration,
      day.dayId,
      isoDay,
      this.reschedulePointId(record),
      record.id,
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: response => {
        if (token !== this.rescheduleLoad) {
          return;
        }
        this.rescheduleSlots = (response.slots ?? []).map(slot => ({
          ...slot,
          start: toHoursMinutesString(String(slot.start)),
          isChoose: false,
        }));
        if (this.rescheduleSlots.length === 0) {
          this.rescheduleSlotsError = 'На этот день свободных окон нет';
        }
      },
      error: () => {
        this.rescheduleSlots = [];
        this.rescheduleSlotsError = 'Не удалось загрузить свободное время';
      },
    });
  }

  private clearReschedule(): void {
    this.rescheduleModalRef = null;
    this.rescheduleRecord = null;
    this.rescheduleDay = null;
    this.rescheduleSlots = [];
    this.rescheduleChoice = null;
    this.rescheduleSaving = false;
  }

  cancel(record: IViewRecordUser) {
    if (!this.id || !canCancelRecord(record)) return;
    delete this.cancelError[record.id];
    this._apiRecords.confirmRecord(this.id,
      {status: RecordStatus.Canceled, id: record.id} as ISendRecord)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: result => {
          if (result.code === 200) {
            record.status = RecordStatus.Canceled;
            void this.getListRecords();
          } else {
            this.cancelError[record.id] = result.message || 'Не удалось отменить запись.';
          }
        },
        error: () => { this.cancelError[record.id] = 'Не удалось отменить запись.'; },
      });
  }

  addReview(record: IViewRecordUser) {
    const eligibility = this.reviewActions[record.id]?.eligibility;
    if (!this.id || !(eligibility?.canReview || eligibility?.existingReviewId)) return;
    const modalRef = this._modal.open(ReviewsUserComponent, {
      centered: true, scrollable: true, backdrop: 'static', keyboard: false, ariaLabelledBy: 'review-dialog-title',
      windowClass: 'verified-review-window',
    });
    modalRef.componentInstance.recordId = record.id;
    modalRef.componentInstance.eligibility = eligibility;
    modalRef.componentInstance.name = eligibility.masterName || record.businessProfile.name;
    modalRef.componentInstance.services = eligibility.services ?? record.services.map(service => service.name);
    void modalRef.result.then(() => this.checkReview(record), () => {});
  }

  checkReview(record: IViewRecordUser): void {
    if (!this.canCheckReview(record)) return;
    this.reviewState(record).pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }

  private canCheckReview(record: IViewRecordUser): boolean {
    if (record.status !== RecordStatus.Success && record.status !== RecordStatus.InWork && record.status !== RecordStatus.Pending
      && record.status !== RecordStatus.Confirm && !record.isHasReview) return false;
    return true;
  }

  private reviewState(record: IViewRecordUser): Observable<unknown> {
    const requested = this.reviewActions[record.id]?.attendanceRequested;
    this.reviewActions[record.id] = { loading: true, attendanceRequested: requested };
    return this.reviews.eligibility(record.id).pipe(
      tap(eligibility => this.reviewActions[record.id] = { loading: false, eligibility, attendanceRequested: requested }),
      catchError(error => { this.reviewActions[record.id] = {
        loading: false, error: reviewError(error, 'Не удалось проверить доступность отзыва.'), attendanceRequested: requested,
      }; return of(null); }),
    );
  }

  requestAttendance(record: IViewRecordUser): void {
    const state = this.reviewActions[record.id];
    if (state?.eligibility?.reason !== 'attendance_confirmation_required' || state.loading) return;
    state.loading = true;
    state.error = undefined;
    this.reviews.requestAttendance(record.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        state.loading = false;
        state.attendanceRequested = true;
      },
      error: error => {
        state.loading = false;
        state.error = reviewError(error, 'Не удалось отправить запрос. Попробуйте ещё раз.');
      },
    });
  }

  protected readonly getColorLine = getColorLine;

  getAvatar(avatar: any) {
    return resolveAvatarUrl(avatar);
  }

  protected readonly getHours = getHours;
  protected readonly getMinutes = getMinutes;
  protected readonly getAddressProfile = getAddressProfile;
  protected readonly formatRub = formatRub;
  protected readonly formatAmount = formatAmount;
  protected readonly formatServicePrice = formatRecordedServicePrice;
  protected readonly formatVisitPrice = formatRecordedVisitPrice;

  checkPhone(businessProfile: IViewBusinessProfile) {
    return businessProfile.phone && businessProfile.phone.length > 0;

  }

  getLinkWhatsApp(businessProfile: IViewBusinessProfile){
    return ``
  }

  checkWhatsApp(businessProfile: IViewBusinessProfile) {
    return businessProfile.whatsApp && businessProfile.whatsApp.length > 1;
  }

  checkWhatsTelegram(businessProfile: IViewBusinessProfile) {
    return businessProfile.telegram && businessProfile.telegram.length > 1;
  }

  protected readonly PaymentMethodType = PaymentMethodType;
  protected readonly toLocale = UTCToLocale;
  protected readonly getStatusDone = getStatusDone;

  checkPaymentType(type: PaymentMethodType, record: IViewRecordUser) {
    return record.methodsPayment.includes(type);
  }

  repeat(record: IViewRecordUser){
    this._router.navigate([`id/${record.businessProfile.id}/choose-date`],
        { queryParams: {recordId: record.id }});
  }

}
