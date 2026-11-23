import { keepAmountsIntact, prizeAllowanceLine } from './giveaway-copy';

describe('giveaway public copy', () => {
  it('keeps a spaced amount with the ruble sign', () => {
    expect(keepAmountsIntact('третье — 1 250 ₽, второе — 750 ₽')).toBe('третье — 1\u00a0250\u00a0₽, второе — 750\u00a0₽');
  });

  it('uses singular wording for one service and one visit', () => {
    expect(prizeAllowanceLine(1, 1, true)).toBe('Одна услуга за один визит. Сверх остатка можно доплатить.');
  });

  it('keeps plural wording for several visits', () => {
    expect(prizeAllowanceLine(2, 2, false)).toBe('До 2 услуг за 2 визита. Выберите услуги в пределах остатка.');
  });
});
