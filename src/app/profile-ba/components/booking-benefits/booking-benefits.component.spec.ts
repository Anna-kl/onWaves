import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { RouterTestingModule } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { BookingBenefitsComponent } from './booking-benefits.component';
import { WelcomeCouponService } from '../../../../services/welcome-coupon.service';
import { PromoSeatsService } from '../../../../services/promo-seats.service';
import { GiveawaysService } from '../../../../services/giveaways.service';

describe('Расчёт при выборе услуг', () => {
  for (const scenario of [
    { name: 'Соблазн, 60 %', original: 2200, discount: 1320, payable: 880 },
    { name: 'другой мастер, 20 %', original: 8000, discount: 1600, payable: 6400 },
    { name: 'Соблазн, 1 000 ₽', original: 2200, discount: 1000, payable: 1200, campaign: 'soblazn-own-1000-202611' },
  ]) {
    it(`не придумывает процент и сохраняет серверные суммы: ${scenario.name}`, () => {
      const welcome = { originalAmount: scenario.original, payableAmount: scenario.original,
        discountAmount: 0, potentialDiscount: 0, couponStatus: 'none', currency: 'RUB' };
      const promo = { status: 'login_required', recordAmount: scenario.original, promoDiscount: scenario.discount,
        payableAmount: scenario.payable, couponDiscount: 0, coupon: welcome, seatsLimit: 5, seatsLeft: 3,
        campaignCode: scenario.campaign };
      const welcomeQuote = jasmine.createSpy('welcomeQuote').and.returnValue(of(welcome));
      const promoQuote = jasmine.createSpy('promoQuote').and.returnValue(of(promo));
      TestBed.configureTestingModule({ imports: [BookingBenefitsComponent, RouterTestingModule], providers: [
        { provide: WelcomeCouponService, useValue: { isLoggedIn: false, quote: welcomeQuote } },
        { provide: PromoSeatsService, useValue: { quoteForBooking: promoQuote } },
        { provide: GiveawaysService, useValue: { findBookingPrize: () => of(null) } },
        { provide: Store, useValue: { select: () => of(null) } },
      ] });
      const fixture = TestBed.createComponent(BookingBenefitsComponent);
      fixture.componentRef.setInput('masterId', 'master');
      fixture.componentRef.setInput('services', [{ id: 'service', price: { price: scenario.original } }]);
      fixture.componentRef.setInput('promoCampaign', scenario.campaign ?? null);
      fixture.detectChanges();
      expect(promoQuote).toHaveBeenCalledWith('master', ['service'], null, null, scenario.campaign ?? null);
      expect(welcomeQuote.calls.count()).toBe(scenario.campaign ? 0 : 1);
      const text = (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
      expect(text).toContain('Скидка по акции');
      expect(text).not.toContain('%');
      expect(fixture.componentInstance.price?.payable).toBe(scenario.payable);
      expect(fixture.componentInstance.price?.promo).toBe(scenario.discount);
      expect(text).toContain(scenario.payable.toLocaleString('ru-RU').replace(/\s+/g, ' '));
    });
  }

  it('скрывает сбой предварительного расчёта и обновляет цену при смене услуги', () => {
    const quote = jasmine.createSpy('quote').and.returnValues(throwError(() => new Error('HTTP 500')),
      of({ originalAmount: 2200, payableAmount: 1900, discountAmount: 300,
        potentialDiscount: 300, couponStatus: 'available', currency: 'RUB' }));
    TestBed.configureTestingModule({ imports: [BookingBenefitsComponent, RouterTestingModule], providers: [
      { provide: WelcomeCouponService, useValue: { isLoggedIn: false, quote } },
      { provide: PromoSeatsService, useValue: { quoteForBooking: () => of(null) } },
      { provide: GiveawaysService, useValue: { findBookingPrize: () => of(null) } },
      { provide: Store, useValue: { select: () => of(null) } },
    ] });
    const fixture = TestBed.createComponent(BookingBenefitsComponent);
    const onPriceChange = jasmine.createSpy('priceChange');
    fixture.componentInstance.priceChange.subscribe(onPriceChange);
    fixture.componentRef.setInput('masterId', 'master');
    fixture.componentRef.setInput('services', [{ id: 'service', price: { price: 2200 } }]);
    fixture.detectChanges();
    expect(fixture.componentInstance.price).toBeNull();
    expect(onPriceChange).toHaveBeenCalledWith(null);
    expect(fixture.nativeElement.textContent.trim()).toBe('');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();

    fixture.componentRef.setInput('services', [{ id: 'other', price: { price: 2200 } }]);
    fixture.detectChanges();
    expect(quote).toHaveBeenCalledWith('master', ['other'], null);
    expect(fixture.componentInstance.price?.payable).toBe(1900);
  });
});
