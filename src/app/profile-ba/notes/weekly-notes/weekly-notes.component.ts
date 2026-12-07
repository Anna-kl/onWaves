import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, PLATFORM_ID, SimpleChanges, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BehaviorSubject, Subject, catchError, distinctUntilChanged, filter, map, merge, of, scan, startWith, switchMap, tap, timer } from 'rxjs';
import { formatScheduleDate, mondayOf, shiftIsoDate, weekSpan } from '../../../DTO/views/schedule/IViewScheduleWeek';
import { RecordStatus } from '../../../DTO/enums/recordStatus';
import { ScheduleService } from '../../../../services/schedule.service';
import { RecordService } from '../../../../services/record.service';
import { getNameCurrency } from '../../../../helpers/common/price.helpers';
import { resolveAvatarUrl } from '../../../../helpers/common/avatar1';
import { BookingJournalWeek, JournalDay, JournalPeriod, JournalVisit } from '../booking-journal-week';

type VisitRow = { kind: 'visit'; period: JournalVisit }
  | { kind: 'request'; request: CalendarDayRequest };

type DayRow = VisitRow | { kind: 'free' | 'break' | 'closed'; period: JournalPeriod };

interface WeekRequest {
  profileId: string;
  anchor?: string;
  pointId?: string | null;
}

interface WeekState {
  week?: BookingJournalWeek;
  loading?: boolean;
  error?: boolean;
}

interface CalendarRequest {
  id: string;
  serviceName: string;
  clientName?: string | null;
  avatarUrl?: string | null;
  amount?: number;
  visitDates?: { date: string; times: string[] }[];
}

type CalendarDayRequest = Omit<CalendarRequest, 'visitDates'> & { times: string[] };

interface CalendarRequestsState {
  byDate: ReadonlyMap<string, CalendarDayRequest[]>;
  error: boolean;
  removed: boolean;
}

const emptyRequests: CalendarRequestsState = { byDate: new Map(), error: false, removed: false };
const requestPlural = new Intl.PluralRules('ru');

const minutes = (clock: string): number => {
  const [hours, mins] = clock.split(':').map(Number);
  return hours * 60 + mins;
};

const localLabel = (date: string, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat('ru-RU', { ...options, timeZone: 'UTC' }).format(new Date(date));

@Component({
  selector: 'app-weekly-notes',
  standalone: true,
  imports: [CommonModule, RouterLink],
  providers: [RecordService],
  templateUrl: './weekly-notes.component.html',
  styleUrls: ['./weekly-notes.component.scss'],
})
export class WeeklyNotesComponent implements OnChanges {
  @Input({ required: true }) profileId = '';
  @Input() selected?: string;
  @Input() mode: 'day' | 'week' = 'day';
  @Input() initialPoint?: string | null;
  @Input() revision = '';
  @Output() daySelected = new EventEmitter<string>();
  @Output() activeDay = new EventEmitter<JournalDay>();
  @Output() pointSelected = new EventEmitter<string | null>();
  @Output() legacyRequested = new EventEmitter<void>();
  @Output() visitSelected = new EventEmitter<{ date: string; id: string; trigger: HTMLElement }>();
  @Output() addSelected = new EventEmitter<{ date: string; dayId?: string; start?: string; pointId: string | null }>();

  private readonly request$ = new BehaviorSubject<WeekRequest>({ profileId: '' });
  private readonly profile$ = new BehaviorSubject('');
  private readonly api = inject(RecordService);
  private readonly platform = inject(PLATFORM_ID);
  readonly reloadRequests = new Subject<void>();
  private readonly dateLabels = new Map<string, string>();
  readonly weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  readonly statusLabels: Record<number, string> = {
    [RecordStatus.Created]: 'Не подтверждено',
    [RecordStatus.Confirm]: 'Ждём встречи',
    [RecordStatus.Canceled]: 'Отменено',
    [RecordStatus.Success]: 'Выполнено',
    [RecordStatus.Pending]: 'Ожидает завершения',
    [RecordStatus.InWork]: 'В процессе',
  };
  readonly formatDate = formatScheduleDate;
  readonly avatar = resolveAvatarUrl;
  monthOpen = false;
  month = '';
  monthLabel = '';
  monthRows: string[][] = [];
  showPast = false;
  twoHours = false;
  shareStatus = '';
  anchor = '';
  today = '';
  pointId: string | null = null;
  points: BookingJournalWeek['points'] = [];
  hasGeneralSchedule = false;
  scaleStart = 540;
  scaleEnd = 1260;
  ticks: string[] = [];
  openDayVisits: string | null = null;
  private loadedWeek?: BookingJournalWeek;
  private publishedDay = '';
  private agreedHoursByDate = new Map<string, JournalPeriod[]>();

  readonly week$ = this.request$.pipe(
    filter(request => !!request.profileId),
    switchMap(request => this.schedules.getBookingJournalWeek(request.profileId, request.anchor, request.pointId).pipe(
      tap(week => this.applyWeek(week)),
      map((week): WeekState => ({ week })),
      catchError(() => of<WeekState>({ error: true })),
      startWith<WeekState>({ loading: true }),
    )),
  );

  readonly calendarRequests$ = this.profile$.pipe(
    distinctUntilChanged(),
    switchMap(profile => {
      if (!profile || !isPlatformBrowser(this.platform)) return of(emptyRequests);
      return merge(timer(0, 20000), this.reloadRequests).pipe(
        switchMap(() => this.api.mobileVisitCalendar(profile).pipe(
          map(response => response.code === 200 && Array.isArray(response.data) ? response.data as CalendarRequest[] : null),
          catchError(() => of(null)),
        )),
        scan((previous: CalendarRequestsState, items): CalendarRequestsState => {
          if (!items) return { ...previous, error: true, removed: false };
          const byDate = new Map<string, CalendarDayRequest[]>();
          for (const { visitDates, ...request } of items) {
            for (const { date, times } of visitDates ?? []) {
              const day = byDate.get(date) ?? [];
              day.push({ ...request, times });
              byDate.set(date, day);
            }
          }
          const ids = new Set(items.map(item => item.id));
          const removed = Array.from(previous.byDate.values()).some(day => day.some(item => !ids.has(item.id)));
          return { byDate, error: false, removed };
        }, emptyRequests),
        tap(state => { if (state.removed) this.load(); }),
        startWith(emptyRequests),
      );
    }),
  );

  constructor(private readonly schedules: ScheduleService) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['profileId']) {
      this.profile$.next(this.profileId);
      this.points = [];
      this.pointId = this.initialPoint ?? null;
      this.today = '';
      this.anchor = this.selected ? mondayOf(this.selected) : '';
      this.monthOpen = false;
      this.loadedWeek = undefined;
      this.publishedDay = '';
      this.load();
      return;
    } else if (changes['selected'] && this.selected) {
      const monday = mondayOf(this.selected);
      if (this.anchor !== monday) {
        this.anchor = monday;
        this.load();
        return;
      }
    }
    if (changes['revision'] && !changes['revision'].firstChange) this.load();
    else if (this.loadedWeek) this.publishDay(this.loadedWeek);
  }

  load(): void {
    this.shareStatus = '';
    this.loadedWeek = undefined;
    this.agreedHoursByDate.clear();
    this.request$.next({ profileId: this.profileId, anchor: this.anchor || undefined, pointId: this.pointId });
  }

  private applyWeek(week: BookingJournalWeek): void {
    this.today = week.today;
    this.anchor = week.days[0].date;
    this.pointId = week.pointId;
    this.points = week.points;
    this.hasGeneralSchedule = week.hasGeneralSchedule;
    for (const day of week.days) {
      this.agreedHoursByDate.set(day.date, day.visits.filter(visit =>
        visit.negotiationRequestId &&
        visit.status !== RecordStatus.Created && visit.status !== RecordStatus.Canceled &&
        minutes(visit.start) < minutes(visit.end) &&
        (!day.work || visit.start < day.work.start || visit.end > day.work.end)));
    }
    this.loadedWeek = week;
    this.publishDay(week);
    const periods = week.days.flatMap(day => [...(day.work ? [day.work] : []), ...day.visits]);
    this.scaleStart = Math.floor(Math.min(540, ...periods.map(period => minutes(period.start))) / 60) * 60;
    this.scaleEnd = Math.min(1440, Math.ceil(Math.max(1260, ...periods.map(period => minutes(period.end))) / 60) * 60);
    this.ticks = Array.from({ length: 5 }, (_, i) => {
      const time = Math.round(this.scaleStart + (this.scaleEnd - this.scaleStart) * i / 4);
      return `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(time % 60).padStart(2, '0')}`;
    });
  }

  moveWeek(offset: number): void {
    if (this.anchor) this.selectWeek(shiftIsoDate(this.anchor, offset * 7), false);
  }

  selectWeek(date: string, closeMonth = true): void {
    this.anchor = date;
    this.showPast = false;
    this.openDayVisits = null;
    if (closeMonth) this.monthOpen = false;
    else if (this.monthOpen) this.setMonth(date.slice(0, 7));
    this.load();
  }

  selectPoint(value: string): void {
    this.pointId = value || null;
    this.pointSelected.emit(this.pointId);
    this.openDayVisits = null;
    this.load();
  }

  selectedDay(week: BookingJournalWeek): JournalDay {
    return week.days.find(day => day.date === this.selected)
      ?? week.days.find(day => day.date === week.today)
      ?? week.days[0];
  }

  private publishDay(week: BookingJournalWeek): void {
    if (this.mode !== 'day') return;
    const day = this.selectedDay(week);
    const key = `${day.date}:${week.pointId}:${day.dayId ?? ''}`;
    if (this.publishedDay === key) return;
    this.publishedDay = key;
    this.activeDay.emit(day);
  }

  chooseDate(date: string): void {
    this.monthOpen = false;
    this.daySelected.emit(date);
  }

  requestsLabel(count: number): string {
    const form = requestPlural.select(count);
    return count + ' ' + (form === 'one' ? 'заявка' : form === 'few' ? 'заявки' : 'заявок');
  }

  dateWithRequests(date: string, count = 0): string {
    const hours = this.agreedHours(date);
    return [this.dayLabel(date),
      hours.length ? 'рабочие часы по согласованию ' + hours.map(period => period.start + '–' + period.end).join(', ') : '',
      count ? this.requestsLabel(count) : ''].filter(Boolean).join(', ');
  }

  agreedHours(date: string): readonly JournalPeriod[] {
    return this.agreedHoursByDate.get(date) ?? [];
  }

  weekRequestCount(dates: string[], requests: CalendarRequestsState): number {
    return new Set(dates.flatMap(date => (requests.byDate.get(date) ?? []).map(item => item.id))).size;
  }

  visitRows(day: JournalDay, requests: CalendarDayRequest[] = []): VisitRow[] {
    const linked = new Set(day.visits.map(visit => visit.negotiationRequestId));
    const rows: VisitRow[] = day.visits.map(period => ({ kind: 'visit', period }));
    for (const request of requests) {
      if (!linked.has(request.id)) rows.push({ kind: 'request', request });
    }
    return rows.sort((a, b) => this.rowStart(a).localeCompare(this.rowStart(b)));
  }

  dayRows(day: JournalDay, requests: CalendarDayRequest[] = []): DayRow[] {
    const rows: DayRow[] = [
      ...this.visitRows(day, requests),
      ...day.free.map((period): DayRow => ({ kind: 'free', period })),
      ...day.closed.map((period): DayRow => ({ kind: 'closed', period })),
    ];
    if (day.break) rows.push({ kind: 'break', period: day.break });
    return rows.sort((a, b) => this.rowStart(a).localeCompare(this.rowStart(b)));
  }

  private rowStart(row: DayRow): string {
    return row.kind === 'request' ? row.request.times[0] ?? '' : row.period.start;
  }

  trackDayRow(index: number, row: DayRow): string {
    if (row.kind === 'request') return 'request-' + row.request.id;
    return row.kind === 'visit' ? row.period.id : [row.kind, row.period.start, row.period.end, index].join(':');
  }

  requestOf(row: DayRow): CalendarDayRequest | null {
    return row.kind === 'request' ? row.request : null;
  }

  visitOf(row: DayRow): JournalVisit | null {
    return row.kind === 'visit' ? row.period : null;
  }

  priceLabel(visit: JournalVisit): string {
    if (visit.price == null || visit.currency == null) return '';
    const amount = visit.price.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
    return `${visit.priceFrom ? 'от ' : ''}${amount} ${getNameCurrency(visit.currency)}`;
  }

  initials(name: string | null | undefined): string {
    return name?.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('ru-RU') || '—';
  }

  toggleVisits(date: string): void {
    this.openDayVisits = this.openDayVisits === date ? null : date;
  }

  openVisit(date: string, id: string, event: Event): void {
    this.visitSelected.emit({ date, id, trigger: event.currentTarget as HTMLElement });
  }

  canAdd(week: BookingJournalWeek): boolean {
    const last = this.mode === 'day' ? this.selectedDay(week) : week.days[6];
    return last.date >= week.today;
  }

  toggleMonth(): void {
    this.monthOpen = !this.monthOpen;
    if (this.monthOpen) {
      const shown = this.loadedWeek ? this.selectedDay(this.loadedWeek).date : this.anchor;
      this.setMonth(shown.slice(0, 7));
    }
  }

  moveMonth(offset: number): void {
    const [year, month] = this.month.split('-').map(Number);
    this.setMonth(new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7));
  }

  private setMonth(month: string): void {
    this.month = month;
    const first = `${month}-01`;
    this.monthLabel = localLabel(first, { month: 'long', year: 'numeric' });
    const rows: string[][] = [];
    for (let week = mondayOf(first); week < first || week.startsWith(month); week = shiftIsoDate(week, 7)) {
      rows.push(Array.from({ length: 7 }, (_, index) => shiftIsoDate(week, index)));
    }
    this.monthRows = rows;
  }

  rangeLabel(date: string): string {
    return date ? weekSpan([date, shiftIsoDate(date, 6)]) : 'Неделя';
  }

  dayLabel(date: string): string {
    let label = this.dateLabels.get(date);
    if (!label) {
      label = localLabel(date, { weekday: 'short', day: 'numeric', month: 'long' });
      label = label[0].toUpperCase() + label.slice(1);
      this.dateLabels.set(date, label);
    }
    return label;
  }

  caption(day: JournalDay, requests: CalendarDayRequest[] = []): string {
    const count = day.visits.length;
    const rest = count % 100;
    const linked = new Set(day.visits.map(visit => visit.negotiationRequestId));
    const pending = requests.filter(request => !linked.has(request.id)).length;
    const bookingLabel = rest % 10 === 1 && rest !== 11 ? 'запись'
      : rest % 10 >= 2 && rest % 10 <= 4 && (rest < 12 || rest > 14) ? 'записи' : 'записей';
    return [count ? count + ' ' + bookingLabel : '', pending ? this.requestsLabel(pending) : '']
      .filter(Boolean).join(' · ') || 'Записей нет';
  }

  eligible(day: JournalDay): JournalPeriod[] {
    return this.twoHours ? day.free.filter(period => minutes(period.end) - minutes(period.start) >= 120) : day.free;
  }

  nearest(week: BookingJournalWeek): { day: JournalDay; period: JournalPeriod } | null {
    for (const day of week.days) {
      const period = (this.mode === 'day' ? day.free : this.eligible(day))[0];
      if (period) return { day, period };
    }
    return null;
  }

  duration(period: JournalPeriod): string {
    const length = minutes(period.end) - minutes(period.start);
    const hours = Math.floor(length / 60);
    const min = length % 60;
    return [hours ? `${hours} ч` : '', min ? `${min} мин` : ''].filter(Boolean).join(' ');
  }

  availability(day: JournalDay): number {
    if (!day.work) return 0;
    const length = minutes(day.work.end) - minutes(day.work.start);
    if (length <= 0) return 0;
    return day.free.reduce((sum, period) => sum + minutes(period.end) - minutes(period.start), 0) * 100 / length;
  }

  pastRange(week: BookingJournalWeek): string {
    const dates = week.days.filter(day => day.date < week.today).map(day => day.date);
    return dates.length > 1 ? weekSpan(dates) : formatScheduleDate(dates[0] ?? '');
  }

  position(time: string): number {
    return Math.max(0, Math.min(100, (minutes(time) - this.scaleStart) * 100 / (this.scaleEnd - this.scaleStart)));
  }

  add(day?: JournalDay, period?: JournalPeriod): void {
    const date = day?.date ?? (this.selected && mondayOf(this.selected) === this.anchor
      ? this.selected : this.anchor <= this.today && this.today <= shiftIsoDate(this.anchor, 6) ? this.today : this.anchor);
    if (!date) return;
    this.addSelected.emit({ date, dayId: day?.dayId ?? undefined, start: period?.start, pointId: this.pointId });
  }

  async share(week: BookingJournalWeek): Promise<void> {
    const windows = week.days.filter(day => this.eligible(day).length);
    if (!windows.length) {
      this.shareStatus = 'Нет окон для отправки.';
      return;
    }
    const lines = windows.map(day =>
      `${this.dayLabel(day.date)}: ${this.eligible(day).map(period => `${period.start}–${period.end}`).join(', ')}`);
    const point = week.points.find(item => item.id === week.pointId);
    try {
      await navigator.clipboard.writeText([`Свободное время${point?.label ? ` · ${point.label}` : ''}`, ...lines].join('\n'));
      this.shareStatus = 'Свободные окна скопированы.';
    } catch {
      this.shareStatus = 'Не удалось скопировать свободные окна.';
    }
  }
}
