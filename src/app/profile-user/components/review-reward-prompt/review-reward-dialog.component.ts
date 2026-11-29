import { CommonModule } from '@angular/common';
import { Component, Input, ViewEncapsulation } from '@angular/core';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { ReviewRewardPromptOffer } from 'src/app/DTO/views/rating/verified-review';
import { formatRub } from 'src/helpers/common/welcome-coupon';

@Component({
  selector: 'app-review-reward-dialog',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section *ngIf="offer as info" class="reward-invitation">
      <button type="button" class="reward-invitation__close" aria-label="Закрыть" (click)="modal.dismiss()">
        <span aria-hidden="true">×</span>
      </button>
      <h2 id="review-reward-title">Оставьте отзыв и получите {{ amount }}</h2>
      <p class="reward-invitation__visit">{{ info.masterName }}{{ serviceNames ? ' · ' + serviceNames : '' }}</p>
      <p id="review-reward-description">Расскажите, как прошёл ваш визит. Купон на {{ amount }} появится в личном кабинете.
        Используйте его у любого мастера OnWaves в течение {{ info.rewardDays }} дней.</p>
      <div class="reward-invitation__actions">
        <button class="reward-invitation__primary" type="button" ngbAutofocus (click)="modal.close(true)">Оставить отзыв</button>
        <button class="reward-invitation__later" type="button" (click)="modal.dismiss()">Позже</button>
      </div>
    </section>
  `,
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['./review-reward-dialog.component.scss'],
})
export class ReviewRewardDialogComponent {
  @Input() offer?: ReviewRewardPromptOffer;

  constructor(readonly modal: NgbActiveModal) {}

  get amount(): string {
    return this.offer ? formatRub(this.offer.rewardAmountKopecks / 100) : '';
  }

  get serviceNames(): string {
    return this.offer?.services.join(', ') ?? '';
  }
}
