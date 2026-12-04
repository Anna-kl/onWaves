import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Component, ElementRef, EventEmitter, HostListener, Inject, Input, OnInit, OnDestroy, Output, PLATFORM_ID, ViewChild, ViewEncapsulation } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { Observable, Subject, Subscription, finalize } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { Service } from '../../../DTO/classes/services/Service';
import { IPrice } from '../../../DTO/views/services/IPrice';
import { displayPriceUnit, formatPriceAmount } from '../../../../helpers/common/price.helpers';
import { CurrencyType } from '../../../DTO/enums/currencyType';
import { GroupService } from '../../../../services/groupservice';
import { getMediaText, isGeneratedMediaName, MediaCard } from '../../../../helpers/common/media.helpers';
import { VideoPlaybackCoordinatorService } from '../../video-player/video-playback-coordinator.service';
import { GuestDiscussionService } from 'src/services/guest-discussion.service';
import { PortfolioComment, PortfolioInteractions, PortfolioInteractionsService } from 'src/services/portfolio-interactions.service';
import { IViewAnswerPost } from 'src/app/DTO/views/posts/IViewAnswerPost';
import { PostService } from 'src/services/posts.service';
import { ContestParticipationComponent } from '../../profile/commonLenta/contest-participation.component';
import { FeedFrame, FeedNavigation, FeedWork, uniqueWorks } from './media-feed.model';
import { MediaFeedViewportComponent } from './media-feed-viewport.component';

@Component({
  selector: 'app-card-detail-modal',
  templateUrl: './card-detail-modal.component.html',
  styleUrls: ['./card-detail-modal.component.scss'],
  providers: [PostService],
  encapsulation: ViewEncapsulation.None
})
export class CardDetailModalComponent implements OnInit, OnDestroy {
  @Input() card!: MediaCard;
  @Input() profileId!: string;
  @Input() linkedServices: Service[] = [];
  @Input() canBook: boolean = false;
  @Input() canBook$?: Observable<boolean>;
  @Input() viewerLabel = 'Портфолио';
  @Input() feedCards: MediaCard[] = [];
  @Input() allServices: Service[] = [];
  @Input() feedWorks: FeedWork[] = [];
  @Input() selectedWork = '';
  @Input() moreWorks$?: Observable<FeedWork[]>;
  @Output() videoStarted = new EventEmitter<void>();
  @Output() mediaStarted = new EventEmitter<string>();

  @ViewChild('infoPanel') private infoPanelRef!: ElementRef<HTMLElement>;
  @ViewChild('discussionPanel') private discussionPanel?: ElementRef<HTMLElement>;
  @ViewChild('captionText') private captionText?: ElementRef<HTMLElement>;
  @ViewChild('captionToggle') private captionToggle?: ElementRef<HTMLButtonElement>;
  @ViewChild(ContestParticipationComponent) private contestControl?: ContestParticipationComponent;
  @ViewChild(MediaFeedViewportComponent) private viewport?: MediaFeedViewportComponent;

  selectedIndex = -1;
  isLoading = false;
  detailsExpanded = false;
  captionExpanded = false;
  videoUnavailable = false;
  position = 0;
  interactions?: PortfolioInteractions;
  commentsOpen = false;
  discussionLoading = false;
  reactionLoading = false;
  commentSending = false;
  discussionError = '';
  comment = '';
  private pendingComment?: { text: string; requestId: string };
  private discussionRequest?: Subscription;
  private readonly drafts = new Map<string, string>();
  private readonly serviceCache = new Map<string, Service[]>();
  private serviceRequest?: Subscription;
  private historyKey?: string;
  private requestedClose = false;
  private panelTrigger?: HTMLElement | null;
  private releaseViewport?: () => void;
  activeWork?: FeedWork;
  zoomed?: FeedFrame;
  end = false;
  postDiscussions: FeedWork[] = [];

  get hasVideoDetails(): boolean {
    return this.isLoading || this.linkedServices.length > 0 || this.paragraphs.length > 1 ||
      this.paragraphs.join(' ').length > 100 || (this.title?.length ?? 0) > 60;
  }

  /** Заголовок из текста или осмысленного имени, без служебного имени файла. */
  get title(): string | null {
    return getMediaText(this.card?.name, this.card?.description).title;
  }

  get paragraphs(): string[] {
    return getMediaText(this.card?.name, this.card?.description).paragraphs;
  }

  get feedText(): string {
    const { title, paragraphs } = getMediaText(this.card?.name, this.card?.description);
    return [...new Set([title, ...paragraphs].filter(Boolean))].join('\n\n') || this.card?.caption || '';
  }

  get feedPreviewText(): string {
    return getMediaText(this.card?.name, this.card?.description).caption || this.card?.caption || '';
  }

  private swipeStartY = 0;
  private swipeDeltaY = 0;
  private isSwiping = false;
  private captionSwipeStart?: { x: number; y: number };

  private destroy$ = new Subject<void>();

  constructor(
    private activeModal: NgbActiveModal,
    private groupService: GroupService,
    private videoCoordinator: VideoPlaybackCoordinatorService,
    private discussion: PortfolioInteractionsService,
    private guests: GuestDiscussionService,
    @Inject(DOCUMENT) private document: Document,
    private host: ElementRef<HTMLElement>,
    @Inject(PLATFORM_ID) private platform: object,
  ) {}

  ngOnInit(): void {
    this.videoCoordinator.pauseAll();
    this.canBook$?.pipe(takeUntil(this.destroy$)).subscribe(canBook => {
      this.canBook = canBook;
    });

    if (this.feedWorks.length) {
      this.watchViewport();
      this.activate(Math.max(0, this.feedWorks.findIndex(work => work.key === this.selectedWork)));
      const win = this.document.defaultView;
      if (win) {
        this.historyKey = crypto.randomUUID();
        this.markHistory();
      }
      this.moreWorks$?.pipe(takeUntil(this.destroy$)).subscribe(extra => {
        this.feedWorks = uniqueWorks([...this.feedWorks, ...extra]);
        if (this.end && this.position < this.feedWorks.length) this.activate(this.position);
      });
      return;
    }
    if (this.feedCards.length) {
      this.position = Math.max(0, this.feedCards.findIndex(item => item.id === this.card.id));
      this.selectLinkedServices();
      this.loadDiscussion();
    }
    if ((!this.linkedServices.length && this.card.serviceIds?.length) || (this.feedCards.length && !this.allServices.length)) {
      this.isLoading = true;

      this.groupService.getAllServices(this.profileId).pipe(
        takeUntil(this.destroy$)
      ).subscribe({
        next: services => {
          this.allServices = services;
          this.selectLinkedServices();
          this.isLoading = false;
        },
        error: (error) => {
          console.error('Failed to load linked services:', error);
          this.isLoading = false;
        }
      });
    }
  }

  ngOnDestroy(): void {
    this.releaseViewport?.();
    const history = this.document.defaultView?.history;
    if (history && this.historyKey && history.state?.owMedia === this.historyKey) {
      const { owMedia, ...state } = history.state;
      history.replaceState(state, '');
    }
    this.destroy$.next();
    this.destroy$.complete();
  }

  close(): void {
    this.finish();
  }

  book(): void {
    const service = this.mainService;
    if (!this.canBook || !service?.id) return;
    this.finish({ action: 'book', service, work: this.activeWork });
  }

  get canViewService(): boolean {
    return !!this.activeWork?.master.slug;
  }

  proceedWithService(): void {
    if (this.canBook) {
      this.book();
      return;
    }
    const service = this.mainService;
    if (this.canViewService && service?.id) {
      this.finish({ action: 'view-service', service, work: this.activeWork });
    }
  }

  move(offset: number): void {
    if (this.feedWorks.length) {
      this.viewport?.moveBy(offset);
      return;
    }
    const next = this.position + offset;
    if (!this.feedCards[next]) return;
    this.videoCoordinator.pauseAll();
    this.position = next;
    this.card = this.feedCards[next];
    this.selectedIndex = -1;
    this.videoUnavailable = false;
    this.detailsExpanded = false;
    this.commentsOpen = false;
    this.comment = '';
    this.pendingComment = undefined;
    this.commentSending = false;
    this.reactionLoading = false;
    this.interactions = undefined;
    this.selectLinkedServices();
    this.infoPanelRef.nativeElement.scrollTop = 0;
    this.loadDiscussion();
  }

  activate(index: number): void {
    if (this.activeWork) this.drafts.set(this.activeWork.key, this.comment);
    this.videoCoordinator.pauseAll();
    this.discussionRequest?.unsubscribe();
    this.serviceRequest?.unsubscribe();
    this.position = index;
    this.captionExpanded = false;
    this.end = index === this.feedWorks.length;
    if (this.end) return;
    const work = this.feedWorks[index];
    this.activeWork = work;
    this.card = work.card;
    this.profileId = work.master.id;
    this.canBook = work.master.canBook;
    this.linkedServices = [];
    this.interactions = undefined;
    this.discussionLoading = false;
    this.discussionError = '';
    this.reactionLoading = false;
    this.commentSending = false;
    this.pendingComment = undefined;
    this.selectedIndex = -1;
    this.detailsExpanded = false;
    this.commentsOpen = false;
    this.comment = this.drafts.get(work.key) ?? '';
    this.allServices = work.services?.length ? work.services : this.serviceCache.get(work.master.id) ?? [];
    this.selectLinkedServices();
    if (work.source === 'album' && work.discussionId) this.loadDiscussion();
    this.fetchServices();
  }

  private fetchServices(): void {
    const work = this.activeWork;
    if (!work || this.allServices.length || this.serviceCache.has(work.master.id) || this.serviceRequest && !this.serviceRequest.closed) return;
    if (!work.master.id || !(this.card.serviceIds?.length || this.interactions?.serviceIds?.length)) return;
    this.isLoading = true;
    this.serviceRequest = this.groupService.getAllServices(work.master.id).pipe(takeUntil(this.destroy$),
      finalize(() => { this.isLoading = false; })).subscribe({
      next: services => {
        this.serviceCache.set(work.master.id, services);
        if (this.activeWork?.key !== work.key) return;
        this.allServices = services;
        this.selectLinkedServices();
      },
      error: () => {},
    });
  }

  get panelOpen(): boolean { return this.commentsOpen || this.detailsExpanded || !!this.zoomed; }
  get feedCount(): number { return this.feedWorks.length || this.feedCards.length; }
  get albumDiscussion(): boolean { return !this.activeWork || this.activeWork.source === 'album' && !!this.activeWork.discussionId; }

  /** iOS overlays the keyboard without resizing the layout viewport. Keep the sheet above it. */
  private watchViewport(): void {
    if (!isPlatformBrowser(this.platform)) return;
    const win = this.document.defaultView;
    const viewport = win?.visualViewport;
    if (!win || !viewport) return;
    const update = () => {
      if (viewport.scale !== 1) return;
      const inset = Math.max(0, win.innerHeight - viewport.height - viewport.offsetTop);
      this.host.nativeElement.style.setProperty('--feed-keyboard-inset', `${inset}px`);
      this.host.nativeElement.style.setProperty('--feed-visible-height', `${viewport.height}px`);
    };
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    update();
    this.releaseViewport = () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }

  onMediaStarted(url: string): void {
    this.mediaStarted.emit(url);
  }

  showProfile(services = false): void {
    this.finish({ action: services ? 'services' : 'profile', work: this.activeWork });
  }

  closePanel(): void {
    this.detailsExpanded = false;
    this.commentsOpen = false;
    this.zoomed = undefined;
    const trigger = this.panelTrigger;
    this.panelTrigger = undefined;
    queueMicrotask(() => { if (trigger?.isConnected) trigger.focus({ preventScroll: true }); });
  }

  openServices(): void {
    this.panelTrigger = this.document.activeElement as HTMLElement | null;
    this.commentsOpen = false;
    this.detailsExpanded = true;
  }

  openZoom(frame: FeedFrame): void {
    if (this.captionExpanded) {
      this.setCaptionExpanded(false);
      return;
    }
    this.panelTrigger = this.document.activeElement as HTMLElement | null;
    this.zoomed = frame;
  }

  setCaptionExpanded(open: boolean, moveFocus = false): void {
    if (this.captionExpanded === open) return;
    this.captionExpanded = open;
    this.cancelCaptionSwipe();
    if (open && this.captionText) this.captionText.nativeElement.scrollTop = 0;
    if (moveFocus) {
      this.document.defaultView?.requestAnimationFrame(() => {
        if (this.captionExpanded !== open || this.panelOpen) return;
        (open ? this.captionText : this.captionToggle)?.nativeElement.focus({ preventScroll: true });
      });
    }
  }

  startCaptionSwipe(event: TouchEvent): void {
    const touch = event.touches.length === 1 ? event.touches[0] : undefined;
    this.captionSwipeStart = touch ? { x: touch.clientX, y: touch.clientY } : undefined;
  }

  endCaptionSwipe(event: TouchEvent): void {
    const start = this.captionSwipeStart;
    const touch = event.changedTouches[0];
    this.cancelCaptionSwipe();
    if (!start || !touch) return;
    const distance = touch.clientY - start.y;
    if (distance > 44 && distance > Math.abs(touch.clientX - start.x)) this.setCaptionExpanded(false);
  }

  cancelCaptionSwipe(): void {
    this.captionSwipeStart = undefined;
  }

  @HostListener('window:popstate')
  back(): void {
    if (!this.historyKey || this.document.defaultView?.history.state?.owMedia === this.historyKey) return;
    if (!this.requestedClose && (this.panelOpen || this.captionExpanded)) {
      if (this.panelOpen) this.closePanel();
      else this.setCaptionExpanded(false);
      this.markHistory();
      return;
    }
    this.activeModal.close();
  }

  @HostListener('keydown', ['$event'])
  keyboard(event: KeyboardEvent): void {
    if (!this.feedWorks.length) return;
    if (event.key === 'Escape') {
      if (this.document.querySelectorAll('ngb-modal-window').length > 1) return;
      event.preventDefault();
      if (this.panelOpen) this.closePanel();
      else if (this.captionExpanded) this.setCaptionExpanded(false, true);
      else this.close();
      return;
    }
    if (this.panelOpen || (event.target as HTMLElement)?.closest('input, textarea, select, [contenteditable], .cdm__caption-sheet')) return;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      this.move(event.key === 'ArrowUp' ? -1 : 1);
    }
  }

  private markHistory(): void {
    const history = this.document.defaultView?.history;
    history?.pushState({ ...history.state, owMedia: this.historyKey }, '');
  }

  private finish(result?: FeedNavigation): void {
    const history = this.document.defaultView?.history;
    const ownsEntry = !!history && !!this.historyKey && history.state?.owMedia === this.historyKey;
    if (result) {
      this.activeModal.close({ ...result, replaceHistoryEntry: ownsEntry });
    } else if (ownsEntry) {
      if (!this.requestedClose) {
        this.requestedClose = true;
        history.back();
      }
    } else {
      this.activeModal.close();
    }
  }

  loadDiscussion(skip = 0): void {
    this.discussionRequest?.unsubscribe();
    this.discussionLoading = true;
    this.discussionError = '';
    const id = this.activeWork?.discussionId ?? this.card.id;
    this.discussionRequest = this.discussion.read(id, skip).pipe(takeUntil(this.destroy$)).subscribe({
      next: state => {
        if (skip && this.interactions) {
          const previous = new Set(this.interactions.comments.map(comment => comment.id));
          state.comments = [...this.interactions.comments, ...state.comments.filter(comment => !previous.has(comment.id))];
        }
        this.interactions = state;
        this.discussionLoading = false;
        this.selectLinkedServices();
        if (this.activeWork) this.fetchServices();
      },
      error: () => {
        this.discussionLoading = false;
        this.discussionError = 'Не удалось загрузить обсуждение.';
      },
    });
  }

  toggleComments(): void {
    this.commentsOpen = !this.commentsOpen;
    if (this.commentsOpen) {
      this.panelTrigger = this.document.activeElement as HTMLElement | null;
      this.detailsExpanded = false;
      if (this.activeWork?.source === 'post' && !this.postDiscussions.includes(this.activeWork)) this.postDiscussions.push(this.activeWork);
      requestAnimationFrame(() => {
        const panel = this.discussionPanel?.nativeElement;
        if (!this.activeWork) panel?.scrollIntoView({ block: 'start' });
        panel?.focus({ preventScroll: true });
      });
    }
  }

  toggleLike(): void {
    if (!this.interactions || this.reactionLoading) return;
    if (this.contestControl?.contest?.canParticipate) {
      void this.contestControl.begin('like');
      return;
    }
    const imageId = this.activeWork?.discussionId ?? this.card.id;
    const liked = !this.interactions.liked;
    this.reactionLoading = true;
    this.discussionError = '';
    this.guests.withContact(this.discussion.token ? this.discussion.react(imageId, liked) : null,
      () => this.guests.react('album', imageId, liked)).pipe(takeUntil(this.destroy$),
        finalize(() => { if (this.card.id === imageId) this.reactionLoading = false; }),
      ).subscribe({
      next: result => {
        if (this.card.id !== imageId || !this.interactions) return;
        Object.assign(this.interactions, result);
      },
      error: error => {
        if (this.card.id !== imageId) return;
        this.discussionError = error.error?.message || 'Не удалось обновить реакцию. Попробуйте ещё раз.';
      },
    });
  }

  get liked(): boolean {
    const contest = this.contestControl?.contest;
    return contest?.canParticipate ? contest.liked : this.interactions?.liked ?? false;
  }

  get likes(): number {
    const contest = this.contestControl?.contest;
    return contest?.canParticipate ? contest.likes : this.interactions?.likes ?? 0;
  }

  get likePending(): boolean {
    return this.reactionLoading || this.contestControl?.pending === true ||
      (!!this.interactions?.contestPostId && this.contestControl?.loaded !== true);
  }

  sendComment(): void {
    const text = this.comment.trim();
    if (!text || !this.interactions || this.commentSending) return;
    if (this.pendingComment?.text !== text) this.pendingComment = { text, requestId: crypto.randomUUID() };
    const requestId = this.pendingComment.requestId;
    const imageId = this.activeWork?.discussionId ?? this.card.id;
    this.commentSending = true;
    this.discussionError = '';
    this.guests.withContact<PortfolioComment>(this.discussion.token ? this.discussion.comment(imageId, requestId, text) : null,
      () => this.guests.comment('album', imageId, requestId, text)).pipe(takeUntil(this.destroy$),
        finalize(() => { if (this.card.id === imageId) this.commentSending = false; }),
      ).subscribe({
      next: comment => {
        if (this.card.id !== imageId) {
          if (this.drafts.get('album:' + imageId) === text) this.drafts.delete('album:' + imageId);
          return;
        }
        this.comment = '';
        this.pendingComment = undefined;
        this.appendComment(comment);
      },
      error: error => {
        if (this.card.id !== imageId) return;
        this.discussionError = error.error?.message || 'Не удалось отправить комментарий. Попробуйте ещё раз.';
      },
    });
  }

  appendComment(comment: PortfolioComment): void {
    if (!this.interactions || this.interactions.comments.some(item => item.id === comment.id)) return;
    this.interactions.comments = [comment, ...this.interactions.comments];
    this.interactions.total++;
  }

  appendContestComment(comment: IViewAnswerPost): void {
    if (!comment.id) return;
    this.appendComment({ id: comment.id, name: comment.displayName || 'Участница конкурса',
      text: comment.text, dateCreated: comment.dateCreated });
  }

  private selectLinkedServices(): void {
    if (this.allServices.length) {
      const ids = new Set([...(this.card.serviceIds ?? []), ...(this.interactions?.serviceIds ?? [])]);
      this.linkedServices = this.allServices.filter(service => !!service.id && ids.has(service.id));
    }
    if (this.linkedServices.length === 1) this.selectedIndex = 0;
    else if (this.selectedIndex >= this.linkedServices.length) this.selectedIndex = -1;
  }

  onSwipeStart(event: TouchEvent): void {
    this.swipeStartY = event.touches[0].clientY;
    this.swipeDeltaY = 0;
    this.isSwiping = true;
    const panel = this.infoPanelRef?.nativeElement;
    if (panel) panel.style.transition = 'none';
  }

  onSwipeMove(event: TouchEvent): void {
    if (!this.isSwiping) return;
    const delta = event.touches[0].clientY - this.swipeStartY;
    if (delta > 0) {
      this.swipeDeltaY = delta;
      const panel = this.infoPanelRef?.nativeElement;
      if (panel) panel.style.transform = `translateY(${delta}px)`;
      event.preventDefault();
    }
  }

  onSwipeEnd(): void {
    if (!this.isSwiping) return;
    this.isSwiping = false;
    const panel = this.infoPanelRef?.nativeElement;
    if (!panel) return;
    panel.style.transition = 'transform 0.3s ease';
    if (this.swipeDeltaY > 120) {
      panel.style.transform = 'translateY(100%)';
      setTimeout(() => this.close(), 300);
    } else {
      panel.style.transform = '';
    }
  }

  selectService(index: number): void {
    // Toggle: отмена выбора при повторном клике, иначе выбор новой услуги
    this.selectedIndex = this.selectedIndex === index ? -1 : index;
  }

  get mainService(): Service | null {
    return this.selectedIndex >= 0 ? this.linkedServices[this.selectedIndex] ?? null : null;
  }

  formatPrice(price: IPrice): string {
    if (!price) return '';
    return formatPriceAmount(price, this.currencySymbol(price.currencyType));
  }

  formatPriceUnit(svc: Service): string {
    return displayPriceUnit(svc?.price, svc?.paymentForType);
  }

  servicePrice(service: Service): string {
    if (this.activeWork?.source === 'promotion') return service.id ? this.activeWork.prices?.[service.id] || '' : '';
    return [this.formatPrice(service.price), this.formatPriceUnit(service)].filter(Boolean).join(' ');
  }

  formatDuration(minutes?: number | null): string {
    if (!minutes || minutes <= 0) return '';
    if (minutes < 60) return `${Math.round(minutes)} мин`;
    const h = minutes / 60;
    const hours = Number.isInteger(h) ? h : h.toFixed(1).replace('.', ',');
    return `${hours} ч`;
  }

  /** @deprecated Используйте isGeneratedMediaName из media.helpers. Оставлено для шаблонов. */
  isUUID(text?: string): boolean {
    return isGeneratedMediaName(text);
  }

  private currencySymbol(type: CurrencyType): string {
    const m: Partial<Record<CurrencyType, string>> = {
      [CurrencyType.RUB]: '₽',
      [CurrencyType.USD]: '$',
      [CurrencyType.EUR]: '€',
      [CurrencyType.KZT]: '₸',
    };
    return m[type] ?? '₽';
  }
}
