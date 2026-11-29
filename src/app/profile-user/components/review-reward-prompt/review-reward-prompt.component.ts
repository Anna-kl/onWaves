import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, Inject, OnInit, PLATFORM_ID } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { Store } from '@ngrx/store';
import { auditTime, firstValueFrom, fromEvent, merge, retry, tap } from 'rxjs';
import { LoginService } from 'src/app/auth/login.service';
import { UserType } from 'src/app/DTO/classes/profiles/profile-user.model';
import { selectProfileMainClient } from 'src/app/ngrx-store/mainClient/store.select';
import { VerifiedReviewsService } from 'src/services/verified-reviews.service';
import { ReviewRewardDialogComponent } from './review-reward-dialog.component';

@Component({ selector: 'app-review-reward-prompt', standalone: true, template: '' })
export class ReviewRewardPromptComponent implements OnInit {
  private readonly checked = new Set<string>();
  private clientId: string | null = null;
  private checking = false;
  private open?: NgbModalRef;

  constructor(private readonly login: LoginService, private readonly store: Store, private readonly router: Router,
    private readonly modals: NgbModal, private readonly api: VerifiedReviewsService, private readonly lifetime: DestroyRef,
    @Inject(DOCUMENT) private readonly document: Document, @Inject(PLATFORM_ID) private readonly platform: object) {}

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platform)) return;
    const profile = this.store.select(selectProfileMainClient).pipe(tap(value => {
      const id = value?.userType === UserType.User ? value.id ?? null : null;
      if (id !== this.clientId) this.open?.dismiss();
      this.clientId = id;
    }));
    const navigation = this.router.events.pipe(tap(event => {
      if (event instanceof NavigationStart) this.open?.dismiss();
    }));
    merge(profile, this.login.isLoad$, navigation, this.modals.activeInstances, fromEvent(this.document, 'focusout'))
      .pipe(auditTime(0), takeUntilDestroyed(this.lifetime))
      .subscribe(() => { void this.offerWhenReady(); });
    this.lifetime.onDestroy(() => this.open?.dismiss());
  }

  private allowedScreen(): boolean {
    const path = this.router.url.split(/[?#]/)[0];
    return this.router.navigated && !this.router.getCurrentNavigation()
      && !/(?:^|\/)(?:choose-service|choose-date|confirm-record\d*|calculator-orders?|payment|checkout|cellings)(?:\/|$)/i.test(path);
  }

  private ready(profileId: string): boolean {
    return this.login.isLoad$.value && this.login.isAuthenticated() && this.clientId === profileId
      && this.allowedScreen() && !this.modals.hasOpenModals()
      && !this.document.activeElement?.closest('input, textarea, select, [contenteditable="true"]')
      && !this.document.querySelector('dialog[open], [role="dialog"][aria-modal="true"], .publication-overlay');
  }

  private async offerWhenReady(): Promise<void> {
    const profileId = this.clientId;
    if (!profileId || this.checked.has(profileId)) return;
    if (this.document.querySelector('ngb-modal-window.verified-review-window')) {
      this.checked.add(profileId);
      return;
    }
    if (this.checking || !this.ready(profileId)) return;

    this.checking = true;
    try {
      const candidate = await firstValueFrom(this.api.rewardPrompt(profileId).pipe(takeUntilDestroyed(this.lifetime)));
      if (!this.ready(profileId) || this.checked.has(profileId)) return;
      if (!candidate) {
        this.checked.add(profileId);
        return;
      }
      const lease = await firstValueFrom(this.api.claimRewardPrompt(profileId, candidate.recordId)
        .pipe(takeUntilDestroyed(this.lifetime)));
      if (!lease) {
        this.checked.add(profileId);
        return;
      }
      if (!this.ready(profileId) || this.checked.has(profileId)) {
        await firstValueFrom(this.api.releaseRewardPrompt(lease.id).pipe(takeUntilDestroyed(this.lifetime)));
        return;
      }

      const popup = this.modals.open(ReviewRewardDialogComponent, {
        centered: true, scrollable: true, windowClass: 'review-reward-window',
        ariaLabelledBy: 'review-reward-title', ariaDescribedBy: 'review-reward-description',
      });
      this.open = popup;
      popup.componentInstance.offer = lease.offer;
      this.checked.add(profileId);
      const hidden = firstValueFrom(popup.hidden);
      const wantsReview = popup.result.then(() => true, () => false);
      try {
        await firstValueFrom(this.api.markRewardPromptShown(lease.id, profileId)
          .pipe(retry({ count: 1, delay: 250 }), takeUntilDestroyed(this.lifetime)));
      } catch {
        popup.dismiss();
      }
      if (await wantsReview) {
        await hidden;
        await this.openReview(profileId, lease.offer.recordId);
      }
    } catch {
      // A failed invitation request cannot interrupt the current screen.
      this.checked.add(profileId);
    } finally {
      this.open = undefined;
      this.checking = false;
      if (this.clientId && !this.checked.has(this.clientId) && this.ready(this.clientId))
        queueMicrotask(() => { void this.offerWhenReady(); });
    }
  }

  private async openReview(profileId: string, recordId: string): Promise<void> {
    const [{ ReviewsUserComponent }, eligibility] = await Promise.all([
      import('../reviews-user/reviews-user.component'),
      firstValueFrom(this.api.eligibility(recordId).pipe(takeUntilDestroyed(this.lifetime))),
    ]);
    if (!eligibility.canReview || profileId !== this.clientId || !this.allowedScreen() || this.modals.hasOpenModals()) return;
    const form = this.modals.open(ReviewsUserComponent, { centered: true, scrollable: true,
      backdrop: 'static', keyboard: false, ariaLabelledBy: 'review-dialog-title', windowClass: 'verified-review-window' });
    form.componentInstance.recordId = recordId;
    form.componentInstance.eligibility = eligibility;
    form.componentInstance.name = eligibility.masterName ?? '';
    form.componentInstance.services = eligibility.services ?? [];
  }
}
