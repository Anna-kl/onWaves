import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { GiveawayCampaign, GiveawayLoad, GiveawayPhase } from '../DTO/views/giveaway/giveaway';
import { GiveawayBannerComponent, GiveawayCommentEntry } from './giveaway-banner.component';

/** Development-only presentation fixture. Never submits entries or changes a campaign. */
@Component({
  selector: 'app-giveaway-card-preview',
  standalone: true,
  imports: [CommonModule, GiveawayBannerComponent],
  templateUrl: './giveaway-card-preview.component.html',
  styleUrls: ['./giveaway-card-preview.component.scss'],
})
export class GiveawayCardPreviewComponent {
  readonly states: { value: GiveawayPhase | 'failed'; label: string }[] = [
    { value: 'active', label: 'Участие открыто' },
    { value: 'scheduled', label: 'До старта' },
    { value: 'awaiting_results', label: 'Ожидание итогов' },
    { value: 'results_published', label: 'Итоги' },
    { value: 'draft', label: 'Черновик' },
    { value: 'archived', label: 'Архив' },
    { value: 'canceled', label: 'Отменён' },
    { value: 'failed', label: 'Ошибка загрузки' },
  ];
  state: GiveawayPhase | 'failed' = 'active';
  readonly commentEntry: GiveawayCommentEntry = {
    publicationUrl: 'http://127.0.0.1:4282/qa-profile-link/lenta/28500000-0000-4000-8000-000000000001?test=1',
    couponTerms: 'Купон победителя можно совместить с другими купонами. Каждый призовой купон применяется один раз к одной услуге',
  };
  private readonly campaign: GiveawayCampaign = {
    code: 'comment-card-design-preview', version: 1, title: 'Розыгрыш OnWaves',
    summary: 'Оставьте комментарий под конкурсной публикацией и напишите, какую услугу хотите',
    phase: 'active', entryMode: 1, configured: true,
    master: { id: '', slug: '', name: '' },
    banner: { homeEnabled: true, masterEnabled: false },
    prizes: [1500, 1000, 500].map((amount, index) => ({
      position: index + 1, rewardType: 'amount_coupon', title: 'Купон на услуги',
      maxAmountRub: amount, serviceNames: [],
    })),
  };
  load: GiveawayLoad<GiveawayCampaign> = { kind: 'ready', value: this.campaign };

  get hidden(): boolean { return ['draft', 'archived', 'canceled'].includes(this.state); }

  selectState(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    const state = this.states.find(item => item.value === value)?.value;
    if (!state) return;
    this.state = state;
    this.load = state === 'failed' ? { kind: 'failed', value: null }
      : { kind: 'ready', value: { ...this.campaign, phase: state } };
  }
}
