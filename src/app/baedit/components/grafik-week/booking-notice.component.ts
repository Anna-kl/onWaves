import { Component, DestroyRef, Input, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, take } from 'rxjs';
import { ScheduleService } from '../../../../services/schedule.service';
import { IBookingNotice } from '../../../DTO/views/schedule/IBookingNotice';
import { bookingNoticeLabel } from '../../../profile-ba/helpers/booking-date';

@Component({
  selector: 'app-booking-notice',
  templateUrl: './booking-notice.component.html',
  styleUrls: ['./booking-notice.component.scss'],
})
export class BookingNoticeComponent implements OnInit {
  @Input() profileId = '';
  settings: IBookingNotice | null = null;
  hours: number | null = null;
  minutes: number | null = null;
  loading = false;
  saving = false;
  feedback = '';
  error = '';
  readonly label = bookingNoticeLabel;

  constructor(private readonly schedules: ScheduleService, private readonly destroyRef: DestroyRef) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    if (!this.profileId || this.loading) return;
    this.loading = true;
    this.error = '';
    this.schedules.getBookingNotice(this.profileId).pipe(
      take(1), takeUntilDestroyed(this.destroyRef), finalize(() => this.loading = false),
    ).subscribe({
      next: ({ code, data, message }) => {
        if (code === 200 && data) this.apply(data);
        else this.error = message || 'Не удалось загрузить настройку записи.';
      },
      error: () => this.error = 'Не удалось загрузить настройку записи.',
    });
  }

  clearFeedback(): void {
    this.feedback = '';
    this.error = '';
  }

  save(): void {
    if (!this.settings || this.saving) return;
    this.clearFeedback();
    const hours = this.hours;
    const minutes = this.minutes;
    if (hours === null || minutes === null || !Number.isInteger(hours) || !Number.isInteger(minutes)
      || hours < 0 || minutes < 0 || minutes >= 60
      || hours * 60 + minutes > this.settings.maximumMinBookingNoticeMinutes) {
      this.error = 'Укажите целые часы и от 0 до 59 минут. Максимум — '
        + this.label(this.settings.maximumMinBookingNoticeMinutes) + '.';
      return;
    }
    this.update(hours * 60 + minutes);
  }

  reset(): void {
    if (!this.settings || this.saving) return;
    this.clearFeedback();
    this.update(null);
  }

  private update(minutes: number | null): void {
    this.saving = true;
    this.schedules.saveBookingNotice(this.profileId, minutes).pipe(
      take(1), takeUntilDestroyed(this.destroyRef), finalize(() => this.saving = false),
    ).subscribe({
      next: ({ code, data, message }) => {
        if (code === 200 && data) {
          this.apply(data);
          this.feedback = minutes === null ? 'Включена настройка сайта.' : 'Срок записи сохранён.';
        } else {
          this.error = message || 'Не удалось сохранить настройку записи.';
        }
      },
      error: () => this.error = 'Не удалось сохранить настройку записи.',
    });
  }

  private apply(settings: IBookingNotice): void {
    this.settings = settings;
    const total = settings.effectiveMinLeadTimeMinutes;
    this.hours = Math.floor(total / 60);
    this.minutes = total % 60;
  }
}
