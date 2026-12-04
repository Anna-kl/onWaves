import {Component, DestroyRef, Inject, OnInit, PLATFORM_ID} from "@angular/core";
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ScheduleService} from "../../../services/schedule.service";
import {RecordService} from "../../../services/record.service";
import {ActivatedRoute, Router} from "@angular/router";
import {NotesService} from "./notes-events.service";
import { isPlatformBrowser, Location } from "@angular/common";
import {IChooseDayOfCalendar} from "../../DTO/views/calendar/IChooseDayOfCalendar";
import { formatDateToString, parseDotDate } from "src/helpers/dateUtils/dateUtils";
import { fromCalendarDateTime, toCalendarDate } from '../helpers/booking-date';
import { JournalDay } from './booking-journal-week';



@Component({
  selector: 'app-common-notes',
  templateUrl: './common-notes.component.html',
  styleUrls: ['./common-notes.component.css'],
  providers: [ScheduleService, RecordService, NotesService]
})
export class CommonNotesComponent implements OnInit {
  id: string|null = null;
  today = new Date();
  isWorkDay: boolean = true;
  recordId?: string;
  /** Меняется после переноса, чтобы календарь заново спросил countNew. */
  calendarStamp = '';
  mode: 'day' | 'week' = 'day';
  weekDate?: string;
  weekPoint?: string | null;
  profileName = '';
  legacyJournal = false;
  constructor(private location: Location,
              private route: ActivatedRoute,
              private router: Router,
              private _events: NotesService,
              private destroyRef: DestroyRef,
              @Inject(PLATFORM_ID) private platformId: object)
               {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = params.get('id');
      if (!id || id === this.id) return;
      this.id = id;
      this.weekDate = undefined;
      this.weekPoint = undefined;
      this._events.transferId(id);
      this.mode = this.readMode();
      this._events.showWeek(this.mode === 'week');
      this.legacyJournal = false;
      this._events.enableOverview(true);
    });
    this._events.calendarRevision.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(revision => {
      if (revision > 0) {
        this.calendarStamp = String(revision);
      }
    });
  }

  ngOnInit(): void {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(data => {
      this.profileName = typeof data['notesProfile']?.name === 'string' ? data['notesProfile'].name.trim() : '';
    });
    this._events.recordId.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      this.recordId = result;
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const date = parseDotDate(params.get('date') ?? '');
      const recordId = params.get('recordId');
      if (recordId) {
        this.setMode('day', false);
        this._events.transferRecordId(recordId);
      }
      if (date) {
        this.today = date;
        this.weekDate = toCalendarDate(date);
        this._events.transferToday({ date, dayId: params.get('dayId') ?? undefined, ifExist: true });
      }
    });
  }

  private get modeKey(): string { return `onwaves.notes.view.${this.id}`; }

  private readMode(): 'day' | 'week' {
    try {
      if (isPlatformBrowser(this.platformId) && localStorage.getItem(this.modeKey) === 'week') return 'week';
    } catch { /* Хранилище может быть отключено в браузере. */ }
    return 'day';
  }

  setMode(mode: 'day' | 'week', persist = true): void {
    this.legacyJournal = false;
    this._events.enableOverview(true);
    this.mode = mode;
    this._events.showWeek(mode === 'week');
    if (persist && isPlatformBrowser(this.platformId)) {
      try { localStorage.setItem(this.modeKey, mode); } catch { /* Режим всё равно переключится. */ }
    }
  }

  openLegacyJournal(): void {
    this.mode = 'day';
    this.legacyJournal = true;
    this._events.showWeek(false);
    this._events.enableOverview(false);
  }

  onDate(day: IChooseDayOfCalendar): void {
    if (day.date) {
      this.today = day.date;
      this.weekDate = toCalendarDate(day.date);
    }
    this.isWorkDay = day.ifExist;
    this._events.transferToday(day);
  }

  openDay(key: string): void {
    const date = fromCalendarDateTime(key, '00:00');
    if (!date) return;
    this.today = date;
    this.weekDate = key;
    this.isWorkDay = true;
    this.setMode('day');
  }

  openVisit(visit: { date: string; id: string; trigger: HTMLElement }): void {
    const date = fromCalendarDateTime(visit.date, '00:00');
    if (date) this._events.openVisit(date, visit.id, visit.trigger);
  }

  syncActiveDay(day: JournalDay): void {
    const date = fromCalendarDateTime(day.date, '00:00');
    if (!date) return;
    this.today = date;
    this._events.transferToday({ date, dayId: day.dayId ?? undefined, ifExist: !!day.work });
  }

  addFromWeek(window: { date: string; dayId?: string; start?: string; pointId: string | null }): void {
    const date = fromCalendarDateTime(window.date, '00:00');
    if (!date) return;
    this.today = date;
    this.weekDate = window.date;
    this._events.transferToday({ date, dayId: window.dayId, ifExist: true });
    void this.router.navigate(['/notes', this.id, 'add-record-ba'], {
      queryParams: { date: formatDateToString(date), dayId: window.dayId, slot: window.start, pointId: window.pointId },
    });
  }

  isMyNote(): boolean {
    return this.route.firstChild?.snapshot.routeConfig?.path !== 'add-record-ba';
  }

  returnToNote() {
    this.location.back();
  }
}

