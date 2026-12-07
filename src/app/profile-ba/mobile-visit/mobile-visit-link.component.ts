import { AsyncPipe, NgIf, isPlatformBrowser } from '@angular/common';
import { Component, Inject, Input, PLATFORM_ID } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BehaviorSubject, catchError, distinctUntilChanged, map, of, switchMap, timer } from 'rxjs';
import { RecordService } from '../../../services/record.service';

@Component({
  selector: 'app-mobile-visit-link',
  standalone: true,
  imports: [AsyncPipe, NgIf, RouterLink],
  providers: [RecordService],
  template: `
    <a *ngIf="id" [routerLink]="['/mobile-visit-requests']" [queryParams]="{ profileId: id }">
      Запросы на согласование <strong *ngIf="awaiting$ | async as count" aria-label="Ожидают ответа">{{ count }}</strong>
    </a>`,
  styles: [`
    :host { display: block; width: 100%; }
    a { display: inline-flex; gap: 7px; align-items: center; min-height: 44px; margin-bottom: 6px; color: #006174; font-weight: 650; }
    strong { padding: 2px 6px; border-radius: 6px; background: #e6f4f3; }
  `],
})
export class MobileVisitLinkComponent {
  private readonly profile$ = new BehaviorSubject('');
  id = '';
  @Input() set profileId(value: string | null) {
    this.id = value || '';
    this.profile$.next(this.id);
  }
  readonly awaiting$ = this.profile$.pipe(distinctUntilChanged(), switchMap(id =>
    id && isPlatformBrowser(this.platform)
      ? timer(0, 20000).pipe(switchMap(() => this.api.mobileVisitRequests(id).pipe(
        map(response => response.code === 200 ? Number(response.data?.awaiting) || 0 : 0),
        catchError(() => of(0)),
      )))
      : of(0),
  ));

  constructor(private readonly api: RecordService, @Inject(PLATFORM_ID) private platform: object) {}
}
