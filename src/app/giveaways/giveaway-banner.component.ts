import { CommonModule, isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit, Component, ElementRef, Inject, Input, OnChanges, OnDestroy, PLATFORM_ID, SimpleChanges,
} from '@angular/core';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { GiveawayCampaign, GiveawayHomeResults, GiveawayLoad, GiveawayPrizePublic } from '../DTO/views/giveaway/giveaway';
import { bannerVisible, formatMsk, giveawayHasVk, giveawayHasWebsite, prizeDeadline } from '../../helpers/giveaway';
import { keepAmountsIntact } from '../../helpers/giveaway-copy';
import { AnalyticsService } from '../../services/analytics.service';
import { GiveawayFeaturedPostComponent } from './giveaway-featured-post.component';

/** Presentation supplied by the contest publication, not a new giveaway API contract. */
export interface GiveawayCommentEntry {
  publicationUrl: string;
  couponTerms: string;
}

@Component({
  selector: 'app-giveaway-banner',
  standalone: true,
  imports: [CommonModule, RouterModule, GiveawayFeaturedPostComponent],
  templateUrl: './giveaway-banner.component.html',
  styleUrls: ['./giveaway-banner.component.scss'],
})
export class GiveawayBannerComponent implements OnChanges, AfterViewInit, OnDestroy {
  @Input() load: GiveawayLoad<GiveawayCampaign> | null = null;
  @Input() variant: 'home' | 'master' = 'home';
  @Input() commentEntry: GiveawayCommentEntry | null = null;

  private viewed = false;
  private viewedCode: string | null = null;
  private observer?: IntersectionObserver;

  constructor(
    private host: ElementRef<HTMLElement>,
    private analytics: AnalyticsService,
    private route: ActivatedRoute,
    @Inject(PLATFORM_ID) private platformId: object,
  ) {}

  get campaign(): GiveawayCampaign | null {
    return this.load?.kind === 'ready' ? this.load.value : null;
  }
  get homeResults(): GiveawayHomeResults | null {
    return this.variant === 'home' ? this.campaign?.homeResults ?? null : null;
  }

  resultPrizeTitle(prize: GiveawayHomeResults['winners'][number]): string {
    return keepAmountsIntact(prize.prizeTitle.replace(new RegExp(`^${prize.position}-е место\\s*[—–-]\\s*`, 'i'), ''));
  }

  get isFeatured(): boolean {return !this.commentEntry&&this.variant==='home'&&this.campaign?.featuredPost?.pinned===true;}

  get shown(): boolean {
    if (this.load?.kind === 'failed') {
      return true;
    }
    if (this.commentEntry && this.campaign?.phase === 'draft') return false;
    return bannerVisible(this.campaign, this.variant);
  }

  get orderedPrizes(): GiveawayPrizePublic[] {
    return [...(this.campaign?.prizes ?? [])].sort((a, b) => a.position - b.position);
  }

  get prizeCountLabel(): string {
    const count = this.orderedPrizes.length;
    const form = new Intl.PluralRules('ru').select(count);
    return `${count} ${form === 'one' ? 'призовое место' : form === 'few' ? 'призовых места' : 'призовых мест'}`;
  }

  get commentStatus(): string {
    switch (this.campaign?.phase) {
      case 'active': return 'Участие открыто';
      case 'scheduled': return 'Скоро начнём';
      case 'awaiting_results': return 'Подводим итоги';
      case 'results_published': return 'Итоги опубликованы';
      default: return '';
    }
  }

  get rulesParagraphs(): string[] {
    return (this.campaign?.rulesText ?? '').split(/\n\s*\n/).filter(paragraph => paragraph.trim());
  }

  get title(): string {
    const campaign = this.campaign;
    if (!campaign) return '';
    if (this.showPrizes) return campaign.title;
    if (campaign.phase === 'results_published') return campaign.title || 'Итоги розыгрыша';
    if (campaign.phase === 'awaiting_results') return 'Приём заявок завершён';
    return campaign.title;
  }

  get showPrizes(): boolean {
    return this.campaign?.phase === 'active' || this.campaign?.phase === 'scheduled';
  }

  get canJoinVk(): boolean {
    return this.vkEntry && this.campaign?.phase === 'active' && !!this.campaign.vkPostUrl && !this.linkToMaster;
  }

  get websiteEntry(): boolean { return giveawayHasWebsite(this.campaign?.entryMode); }
  get vkEntry(): boolean { return giveawayHasVk(this.campaign?.entryMode); }

  get linkToMaster(): boolean { return !this.campaign?.configured && !this.websiteEntry && this.variant === 'home' && this.showPrizes; }

  get entryParams(): Record<string, string> {
    if (!this.websiteEntry || this.campaign?.phase !== 'active') return {};
    const params: Record<string, string> = { participate: '1', entryPoint: this.variant };
    for (const name of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) {
      const value = this.route.snapshot.queryParamMap.get(name);
      if (value && /^[a-z][a-z0-9_-]{0,63}$/i.test(value) && !/\d{10}/.test(value)) params[name] = value;
    }
    return params;
  }

  get introText(): string {
    return keepAmountsIntact(this.campaign?.summary ?? '');
  }

  prizeCaption(prize: GiveawayPrizePublic): string {
    return keepAmountsIntact(prize.title);
  }

  get deadline(): string | null {
    const campaign = this.campaign;
    if (!campaign) {
      return null;
    }
    if (campaign.phase === 'scheduled') {
      return formatMsk(campaign.startsAt);
    }
    if (campaign.phase === 'active') {
      return campaign.configured ? formatMsk(campaign.entriesCloseAt) : prizeDeadline(campaign.entriesCloseAt);
    }
    return null;
  }

  get resultsDate(): string | null {
    return formatMsk(this.campaign?.resultsPlannedAt, false);
  }

  get cta(): string {
    const phase = this.campaign?.phase;
    if (this.websiteEntry && phase === 'active') return 'Участвовать';
    if (this.websiteEntry && phase === 'scheduled') return 'Условия розыгрыша';
    if (phase === 'results_published') {
      return 'Смотреть итоги';
    }
    if (phase === 'scheduled' || phase === 'awaiting_results') {
      return 'Посмотреть условия';
    }
    return this.variant === 'home' ? 'Условия и участие' : 'Посмотреть условия';
  }

  get detailsLink(): string {
    return '/giveaways/' + this.campaign?.code;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['load']) {
      if (this.viewedCode !== this.campaign?.code) this.viewed = false;
      this.watchView();
    }
  }

  ngOnDestroy(): void { this.observer?.disconnect(); }

  ngAfterViewInit(): void {
    this.watchView();
  }

  openDetails(): void {
    const campaign = this.campaign;
    if (!campaign) {
      return;
    }
    this.analytics.trackGiveaway('giveaway_details_open', {
      campaignCode: campaign.code,
      placement: this.variant,
      phase: campaign.phase,
    });
  }

  openVk(): void {
    const campaign = this.campaign;
    if (!campaign) return;
    this.analytics.trackGiveaway('giveaway_vk_click', {
      campaignCode: campaign.code,
      placement: this.variant,
      phase: campaign.phase,
    });
  }

  private watchView(): void {
    if (!isPlatformBrowser(this.platformId) || !this.shown || !this.campaign || this.viewed) {
      return;
    }
    const node = this.host.nativeElement;
    if (typeof IntersectionObserver === 'undefined') {
      this.markViewed();
      return;
    }
    this.observer?.disconnect();
    this.observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        this.markViewed();
        this.observer?.disconnect();
      }
    }, { threshold: 0.4 });
    this.observer.observe(node);
  }

  private markViewed(): void {
    if (this.viewed || !this.campaign) {
      return;
    }
    this.viewed = true;
    this.viewedCode = this.campaign.code;
    this.analytics.trackGiveaway('giveaway_banner_view', {
      campaignCode: this.campaign.code,
      placement: this.variant,
      phase: this.campaign.phase,
    });
  }
}
