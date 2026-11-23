import { BehaviorSubject, ReplaySubject, of } from 'rxjs';
import { HomeMaster, HomePerks } from 'src/services/home-showcase.service';
import { HomeCardOffer, PublicationBatch } from 'src/services/promotion-publications.service';
import { MainPageComponent } from './main-page.component';

describe('Публикации на карточках главной',()=>{
  function setup(browser:boolean){
    const masters=Array.from({length:8},(_,i)=>({id:String(i),bookingEnabled:true,hasCardDetails:false})) as HomeMaster[];
    const state=new BehaviorSubject<PublicationBatch>({items:[],managedSources:[]});
    const getPerks=jasmine.createSpy('legacy per-card request');
    const page=Object.assign(Object.create(MainPageComponent.prototype),{
      isBrowser:browser,filter$:new BehaviorSubject('all'),feedRequested$:new ReplaySubject<void>(1),publications:{state$:state},
      showcase:{getMastersLoad:()=>of({kind:'loaded',masters}),getMasters:()=>of(masters),getPerks},
    }) as MainPageComponent;
    (page as any).initShowcase();return {page,state,getPerks};
  }
  it('читает опубликованную редакцию из общего пакета и убирает её после снятия',()=>{
    const {page,state,getPerks}=setup(true);let result:Record<string,HomePerks>={};const sub=page.perks$.subscribe(value=>result=value);
    expect(result).toEqual({});
    state.next({items:[{id:'new',masterId:'7',sourceType:'promo_seats',badgeText:'−40%',mandatoryTerms:[],
      content:{placements:['home_master_card','profile'],shortTitle:'Новый мастер',offer:{title:'Новое предложение'}},facts:{seats:{excludeWelcomeCoupon:true}}} as any],managedSources:[]});
    expect(result['7'].promo?.title).toBe('Новый мастер');expect(result['7'].promo?.fragment).toBe('publication-new');
    state.next({items:[],managedSources:[{masterId:'7',sourceType:'promo_seats',sourceId:'source'}]});expect(result).toEqual({});
    expect(getPerks).not.toHaveBeenCalled();sub.unsubscribe();
  });
  it('SSR использует только тот же публичный пакет без запросов на каждого мастера',()=>{
    const {page,getPerks}=setup(false);page.perks$.subscribe();expect(getPerks).not.toHaveBeenCalled();
  });
  it('показывает публичную акцию и розыгрыш только у их мастера', () => {
    const { page, state, getPerks } = setup(false);
    let cards: Record<string, HomeCardOffer[]> = {};
    const sub = page.cardOffers$.subscribe(value => cards = value);
    const promo: HomeCardOffer = {
      masterId: '7', sourceType: 'promo_seats', sourceId: 'seat', title: 'Скидка на маникюр', badge: '−60%', path: '/studio/usloviya',
    };
    const draw: HomeCardOffer = {
      masterId: '6', sourceType: 'giveaway', sourceId: 'draw', title: 'Два приза', badge: 'Розыгрыш', path: '/giveaways/draw',
    };
    state.next({ items: [], managedSources: [], homeCardOffers: [promo, draw] });
    expect(cards).toEqual({ '6': [draw], '7': [promo] });

    const withdrawn = { ...promo, placements: ['home_master_card'] };
    state.next({ items: [], managedSources: [withdrawn], homeCardOffers: [promo, draw] });
    expect(cards).toEqual({ '6': [draw] });
    state.next({ items: [], managedSources: [withdrawn], homeCardOffers: [draw], failed: true });
    expect(cards).toEqual({});
    expect(getPerks).not.toHaveBeenCalled();
    sub.unsubscribe();
  });

  it('учитывает снятую публикацию родительской кампании приветственного купона', () => {
    const { page, state } = setup(true);
    let cards: Record<string, HomeCardOffer[]> = {};
    const sub = page.cardOffers$.subscribe(value => cards = value);
    const coupon: HomeCardOffer = {
      masterId: '7', sourceType: 'welcome_policy', sourceId: 'policy', welcomeCampaignId: 'campaign',
      title: 'Приветственный купон', badge: 'Купон 500 ₽', path: '/studio',
    };
    state.next({
      items: [], homeCardOffers: [coupon],
      managedSources: [{ masterId: '7', sourceType: 'welcome_campaign', sourceId: 'campaign', placements: ['home_master_card'] }],
    });
    expect(cards).toEqual({});
    sub.unsubscribe();
  });
});
