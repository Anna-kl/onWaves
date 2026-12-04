import { CommonModule, DOCUMENT, isPlatformBrowser } from '@angular/common';
import { AfterViewInit, Component, ElementRef, EventEmitter, HostListener, Inject, Input, OnDestroy, OnInit, Output, PLATFORM_ID, ViewChild } from '@angular/core';
import { VideoPlaybackCoordinatorService } from '../../video-player/video-playback-coordinator.service';
import { FeedFrame, FeedWork, framesOf } from './media-feed.model';

@Component({
  standalone: true,
  selector: 'app-media-feed-viewport',
  imports: [CommonModule],
  templateUrl: './media-feed-viewport.component.html',
  styleUrls: ['./media-feed-viewport.component.scss'],
})
export class MediaFeedViewportComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input({ required: true }) works!: FeedWork[];
  @Input() index = 0;
  @Input() set paused(value: boolean) {
    this.suspended = value;
    if (value) this.player?.nativeElement.pause();
    else this.play(false);
  }
  @Output() positionChange = new EventEmitter<number>();
  @Output() started = new EventEmitter<string>();
  @Output() zoom = new EventEmitter<FeedFrame>();
  @ViewChild('viewport', { static: true }) private viewport!: ElementRef<HTMLDivElement>;
  @ViewChild('player') private player?: ElementRef<HTMLVideoElement>;

  near = 0;
  frameIndex = 0;
  muted = true;
  playing = false;
  loading = true;
  moving = false;
  failed = new Set<string>();
  retryVersion = new Map<string, number>();
  private settled = 0;
  private suspended = false;
  private manuallyPaused = false;
  private enabled = false;
  private settleTimer?: ReturnType<typeof setTimeout>;
  private lastWheel = 0;
  private resize?: ResizeObserver;
  private restoreAutoplay?: () => void;

  constructor(private coordinator: VideoPlaybackCoordinatorService, @Inject(DOCUMENT) private doc: Document,
    @Inject(PLATFORM_ID) private platform: object) {}

  ngOnInit(): void {
    this.settled = this.index;
    this.near = this.index;
  }

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platform)) return;
    this.restoreAutoplay = this.coordinator.suspendViewportAutoplay();
    const view = this.viewport.nativeElement;
    view.scrollTop = this.index * view.clientHeight;
    this.enabled = true;
    this.resize = new ResizeObserver(() => {
      if (!this.moving) view.scrollTop = this.settled * view.clientHeight;
    });
    this.resize.observe(view);
  }

  ngOnDestroy(): void {
    clearTimeout(this.settleTimer);
    this.resize?.disconnect();
    this.player?.nativeElement.pause();
    this.coordinator.pauseAll();
    this.restoreAutoplay?.();
  }

  trackWork = (_: number, work: FeedWork) => work.key;
  trackFrame = (index: number, frame: FeedFrame) => frame.url + ':' + index + ':' + (this.retryVersion.get(frame.url) ?? 0);
  frames = framesOf;

  get currentFrames(): FeedFrame[] { return this.works[this.index] ? framesOf(this.works[this.index]) : []; }

  show(i: number): boolean { return Math.abs(this.near - i) <= 1 || i === this.index; }

  moveBy(offset: number): void {
    if (!this.enabled || this.moving || this.suspended) return;
    const next = this.settled + offset;
    if (next < 0 || next > this.works.length) return;
    const view = this.viewport.nativeElement;
    this.beginMovement();
    view.scrollTo({ top: next * view.clientHeight, behavior: this.motionReduced ? 'auto' : 'smooth' });
    this.waitForSnap();
  }

  wheel(event: WheelEvent): void {
    if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || !event.deltaY) return;
    if ((event.target as HTMLElement).closest('button, input, select, textarea')) return;
    event.preventDefault();
    const now = performance.now();
    const gap = now - this.lastWheel;
    this.lastWheel = now;
    if (gap > 150 || now < 150) this.moveBy(Math.sign(event.deltaY));
  }

  scroll(): void {
    if (!this.enabled) return;
    const view = this.viewport.nativeElement;
    const index = Math.min(this.works.length, Math.max(0, Math.round(view.scrollTop / (view.clientHeight || 1))));
    if (index === this.near && Math.abs(view.scrollTop - this.settled * view.clientHeight) < 1 && !this.moving) return;
    this.near = index;
    this.beginMovement();
    this.waitForSnap();
  }

  private beginMovement(): void {
    if (this.moving) return;
    this.moving = true;
    this.player?.nativeElement.pause();
  }

  private waitForSnap(): void {
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => {
      const view = this.viewport.nativeElement;
      const index = Math.min(this.works.length, Math.max(0, Math.round(view.scrollTop / (view.clientHeight || 1))));
      const target = index * view.clientHeight;
      if (Math.abs(view.scrollTop - target) > 1) view.scrollTop = target;
      this.moving = false;
      this.near = index;
      if (index !== this.settled) {
        const strip = this.activeStrip();
        if (strip && this.frameIndex !== 0) strip.scrollLeft = 0;
        this.settled = index;
        this.frameIndex = 0;
        this.loading = true;
        this.manuallyPaused = false;
        this.positionChange.emit(index);
      } else {
        this.play(false);
      }
    }, 115);
  }

  switchFrame(offset: number): void {
    const strip = this.activeStrip();
    if (!strip) return;
    const next = this.frameIndex + offset;
    if (next < 0 || next >= this.currentFrames.length) return;
    strip.scrollTo({ left: next * strip.clientWidth, behavior: this.motionReduced ? 'auto' : 'smooth' });
  }

  private activeStrip(): HTMLDivElement | null {
    return this.viewport.nativeElement.querySelector<HTMLDivElement>('.ow-feed-slide[aria-hidden="false"] .ow-feed-frames');
  }

  framesScrolled(event: Event): void {
    const strip = event.currentTarget as HTMLDivElement;
    const next = Math.round(strip.scrollLeft / (strip.clientWidth || 1));
    if (next !== this.frameIndex) {
      this.player?.nativeElement.pause();
      this.frameIndex = next;
      this.loading = true;
      this.manuallyPaused = false;
    }
  }

  get motionReduced(): boolean {
    return this.doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
  }

  play(user: boolean): void {
    const video = this.player?.nativeElement;
    if (!video || this.moving || this.suspended || this.doc.hidden || (!user && (this.motionReduced || this.manuallyPaused))) return;
    video.muted = this.muted;
    this.coordinator.claim(video);
    void video.play().catch(() => { this.playing = false; });
  }

  togglePlayback(): void {
    const video = this.player?.nativeElement;
    this.manuallyPaused = !!video && !video.paused;
    if (this.manuallyPaused) video?.pause();
    else this.play(true);
  }

  toggleSound(): void {
    this.muted = !this.muted;
    if (this.player) {
      this.player.nativeElement.muted = this.muted;
      if (!this.manuallyPaused) this.play(true);
    }
  }

  stopped(): void { this.playing = false; }

  @HostListener('document:visibilitychange')
  visibility(): void {
    if (this.doc.hidden) this.player?.nativeElement.pause();
  }

  retry(url: string): void {
    this.failed.delete(url);
    this.loading = true;
    this.retryVersion.set(url, (this.retryVersion.get(url) ?? 0) + 1);
  }
}
