import { registerLocaleData } from '@angular/common';
import localeRu from '@angular/common/locales/ru';
import { LOCALE_ID, PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { GiveawayCampaign, GiveawayPhase } from '../DTO/views/giveaway/giveaway';
import { AnalyticsService } from '../../services/analytics.service';
import { GiveawaysService } from '../../services/giveaways.service';
import { GiveawayBannerComponent } from './giveaway-banner.component';

registerLocaleData(localeRu);

describe('Giveaway banner: comment publication', () => {
  let fixture: ComponentFixture<GiveawayBannerComponent>;
  const campaign: GiveawayCampaign = {
    code: 'test-comment-draw', version: 1, phase: 'active', entryMode: 1, configured: true,
    title: 'Розыгрыш OnWaves', summary: 'Оставьте комментарий под конкурсной публикацией и напишите, какую услугу хотите',
    master: { id: 'test-master', name: 'Тест', slug: 'test-master' },
    banner: { homeEnabled: true, masterEnabled: false },
    prizes: [1500, 1000, 500].map((amount, index) => ({ position: index + 1, maxAmountRub: amount,
      title: 'Купон на услуги', rewardType: 'amount_coupon', serviceNames: [] })),
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GiveawayBannerComponent, RouterTestingModule],
      providers: [
        { provide: PLATFORM_ID, useValue: 'server' },
        { provide: LOCALE_ID, useValue: 'ru' },
        { provide: AnalyticsService, useValue: { trackGiveaway: () => {} } },
        { provide: GiveawaysService, useValue: {} },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(GiveawayBannerComponent);
    fixture.componentRef.setInput('commentEntry', {
      publicationUrl: '/test-master/lenta/test-post#comments',
      couponTerms: 'Купон победителя можно совместить с другими купонами. Каждый призовой купон применяется один раз к одной услуге',
    });
  });

  function render(phase: GiveawayPhase = 'active', overrides: Partial<GiveawayCampaign> = {}): HTMLElement {
    fixture.componentRef.setInput('load', { kind: 'ready', value: { ...campaign, phase, ...overrides } });
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('shows all three exact amounts, approved terms, and a link to comments without fabricated dates', () => {
    const root = render();
    expect(root.querySelector('h2')?.textContent).toBe('Розыгрыш OnWaves');
    expect(root.textContent).toContain('3 призовых места');
    expect(Array.from(root.querySelectorAll('.gw-comment__amount')).map(node => node.textContent?.replace(/\s/g, '')))
      .toEqual(['1500₽', '1000₽', '500₽']);
    expect(root.textContent).toContain('можно совместить с другими купонами');
    expect(root.textContent).toContain('один раз к одной услуге');
    const cta = root.querySelector('a')!;
    expect(cta.getAttribute('href')).toBe('/test-master/lenta/test-post#comments');
    expect(cta.textContent?.trim()).toBe('Участвовать');
    expect(root.querySelector('.gw-comment__deadline')).toBeNull();
  });

  it('uses supplied prize amounts and positions without mutating the campaign', () => {
    const prizes = [{ ...campaign.prizes[0], position: 2, maxAmountRub: 900 },
      { ...campaign.prizes[1], position: 1, maxAmountRub: 2200 }];
    const root = render('active', { prizes });
    expect(root.textContent).toContain('2 призовых места');
    expect(root.querySelector('.gw-comment__amount')?.textContent?.replace(/\s/g, '')).toBe('2200₽');
    expect(prizes[0].position).toBe(2);
  });

  for (const [phase, label] of [['scheduled', 'Условия розыгрыша'], ['awaiting_results', 'Посмотреть условия'],
    ['results_published', 'Смотреть итоги']] as const) {
    it(`does not invite participation in ${phase}`, () => {
      const root = render(phase);
      expect(root.querySelector('a')?.textContent?.trim()).toBe(label);
      if (phase !== 'scheduled') expect(root.querySelector('.gw-comment__prizes')).toBeNull();
    });
  }

  for (const phase of ['draft', 'archived', 'canceled'] as const) {
    it(`hides the comment card in ${phase}`, () => {
      expect(render(phase).querySelector('section')).toBeNull();
    });
  }

  it('honors the home placement setting', () => {
    expect(render('active', { banner: { homeEnabled: false, masterEnabled: true } }).querySelector('section')).toBeNull();
  });

  it('distinguishes API failure from a finished contest and offers no participation action', () => {
    fixture.componentRef.setInput('load', { kind: 'failed', value: null });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('временно недоступна');
    expect(fixture.nativeElement.querySelector('a')).toBeNull();
  });

  it('keeps the existing template and entry URL when commentEntry is absent', () => {
    fixture.componentRef.setInput('commentEntry', null);
    const root = render();
    expect(root.querySelector('.gw-comment')).toBeNull();
    expect(root.querySelector('.gw-banner')).not.toBeNull();
    expect(root.querySelector('.gw-banner__cta')?.getAttribute('href'))
      .toBe('/giveaways/test-comment-draw?participate=1&entryPoint=home');
  });
});
