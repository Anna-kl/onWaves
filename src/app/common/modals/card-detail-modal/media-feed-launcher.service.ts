import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { firstValueFrom, Observable } from 'rxjs';
import { PaymentForType } from 'src/app/DTO/enums/paymentForType';
import { CardDetailModalComponent } from './card-detail-modal.component';
import { FeedNavigation, FeedWork, uniqueWorks } from './media-feed.model';

interface Guide {
  works: FeedWork[];
  key: string;
  title: string;
  more$?: Observable<FeedWork[]>;
  canBook$?: Observable<boolean>;
  started?: (url: string) => void;
}

@Injectable({ providedIn: 'root' })
export class MediaFeedLauncher {
  private openModal?: NgbModalRef;
  private restore?: { url: string; scroll: number; guide: Guide };
  private fromHistory = false;

  constructor(private readonly modal: NgbModal, private readonly router: Router,
    @Inject(DOCUMENT) private readonly document: Document, @Inject(PLATFORM_ID) private readonly platform: object) {
    if (!isPlatformBrowser(platform)) return;
    router.events.subscribe(event => {
      if (event instanceof NavigationStart) this.fromHistory = event.navigationTrigger === 'popstate';
      if (event instanceof NavigationEnd && this.fromHistory && this.restore?.url === event.urlAfterRedirects) {
        const saved = this.restore;
        this.restore = undefined;
        this.document.defaultView?.requestAnimationFrame(() => {
          this.document.defaultView?.scrollTo(0, saved.scroll);
          this.open(saved.guide, saved.scroll);
        });
      }
    });
  }

  open(guide: Guide, savedScroll?: number): void {
    if (!isPlatformBrowser(this.platform) || this.openModal) return;
    const works = uniqueWorks(guide.works);
    const start = works.find(work => work.key === guide.key);
    if (!start) return;
    const originalUrl = this.router.url;
    const win = this.document.defaultView;
    const scroll = savedScroll ?? win?.scrollY ?? 0;
    const trigger = this.document.activeElement as HTMLElement | null;
    const ref = this.modal.open(CardDetailModalComponent, {
      windowClass: 'card-detail-modal portfolio-feed-modal portfolio-feed-modal--snap',
      backdrop: 'static', keyboard: false, ariaLabelledBy: 'cdm-viewer-title',
    });
    this.openModal = ref;
    const viewer: CardDetailModalComponent = ref.componentInstance;
    viewer.card = start.card;
    viewer.selectedWork = guide.key;
    viewer.feedWorks = works;
    viewer.moreWorks$ = guide.more$;
    viewer.canBook$ = guide.canBook$;
    viewer.viewerLabel = guide.title;
    const analytics = guide.started ? viewer.mediaStarted.subscribe(guide.started) : undefined;
    const hidden = firstValueFrom(ref.hidden);
    let leavingProfile = false;
    ref.hidden.subscribe(() => {
      win?.requestAnimationFrame(() => win.requestAnimationFrame(() => {
        if (leavingProfile || this.router.url !== originalUrl) return;
        win.scrollTo(0, scroll);
        if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      }));
    });

    void hidden.then(() => {
      analytics?.unsubscribe();
      if (this.openModal === ref) this.openModal = undefined;
    });
    void ref.result.then(async (result?: FeedNavigation) => {
      const work = result?.work;
      const slug = work?.master.slug;
      if (!result || !work || !slug) return;
      const test = this.router.parseUrl(originalUrl).queryParams['test'];
      const queryParams = test === '1' ? { test: '1' } : {};
      const service = result.service;
      if ((result.action === 'book' && service?.id) || (result.action === 'services' && work.master.canBook)) {
        leavingProfile = true;
        await hidden;
        this.restore = { url: originalUrl, scroll, guide: { ...guide, works: viewer.feedWorks, key: work.key } };
        const step = service?.isTimeUnlimited ? 'confirm-record'
          : !service || service.paymentForType === PaymentForType.ForHour ? 'choose-service' : 'choose-date';
        void this.router.navigate(['/', slug, step], { replaceUrl: result.replaceHistoryEntry, queryParams: {
          ...queryParams, serviceId: service?.id,
          promoCampaign: this.router.parseUrl(originalUrl).queryParams['promoCampaign'] || work.promoCampaign
        } })
          .then(navigated => { if (!navigated) this.restore = undefined; }, () => { this.restore = undefined; });
      } else if (result.action === 'view-service' && service?.id) {
        leavingProfile = true;
        await hidden;
        this.restore = { url: originalUrl, scroll, guide: { ...guide, works: viewer.feedWorks, key: work.key } };
        void this.router.navigate(['/', slug], {
          replaceUrl: result.replaceHistoryEntry,
          queryParams: { ...queryParams, viewService: service.id },
        }).then(navigated => {
          if (navigated) return;
          this.restore = undefined;
          this.document.getElementById('service-' + service.id)?.scrollIntoView({ block: 'start' });
        }, () => { this.restore = undefined; });
      } else if (result.action === 'profile') {
        await hidden;
        void this.router.navigate(['/', slug], { replaceUrl: result.replaceHistoryEntry, queryParams });
      }
    }, () => {});
  }
}
