import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { HomeCardOffer, PromotionPublicationsService, PublicationBatch } from './promotion-publications.service';

describe('Обновление публикаций API',()=>{
  beforeEach(()=>TestBed.configureTestingModule({imports:[HttpClientTestingModule]}));
  afterEach(()=>TestBed.inject(HttpTestingController).verify());
  const create=(platform='browser')=>new PromotionPublicationsService(TestBed.inject(HttpClient),TestBed.inject(HttpBackend),platform as unknown as object,document);
  const batch={items:[],managedSources:[{masterId:'master',sourceType:'welcome_policy',sourceId:'policy'}]};
  it('публикация только на главной не скрывает исходное предложение профиля',fakeAsync(()=>{
    const service=create(),http=TestBed.inject(HttpTestingController);const sub=service.state$.subscribe();tick(0);
    http.expectOne(r=>r.url.endsWith('promotions/publications')).flush({items:[],managedSources:[{masterId:'master',sourceType:'landing_offer',sourceId:'source',placements:['home_master_card']}]});
    expect(service.managed('master','landing_offer','source')).toBeFalse();
    expect(service.managed('master','landing_offer','source','home_master_card')).toBeTrue();sub.unsubscribe();
  }));
  it('делит один запрос и один цикл между всеми карточками, обновляет по фокусу',fakeAsync(()=>{
    const service=create(),http=TestBed.inject(HttpTestingController);const a=service.state$.subscribe(),b=service.state$.subscribe();
    tick(0);http.expectOne(r=>r.url.endsWith('promotions/publications')).flush(batch);
    expect(service.managed('master','welcome')).toBeTrue();
    tick(30_000);http.expectOne(r=>r.url.endsWith('promotions/publications')).flush(batch);
    window.dispatchEvent(new Event('focus'));http.expectOne(r=>r.url.endsWith('promotions/publications')).flush(batch);
    a.unsubscribe();b.unsubscribe();tick(60_000);http.expectNone(r=>r.url.endsWith('promotions/publications'));
  }));
  it('при ошибке не возвращает старую рекламу из legacy',fakeAsync(()=>{
    const service=create(),http=TestBed.inject(HttpTestingController);let state:any;const sub=service.state$.subscribe(value=>state=value);
    tick(0);http.expectOne(r=>r.url.endsWith('promotions/publications')).flush(batch);
    tick(30_000);http.expectOne(r=>r.url.endsWith('promotions/publications')).flush('Unavailable',{status:503,statusText:'Unavailable'});
    expect(state.failed).toBeTrue();expect(state.items).toEqual([]);expect(service.managed('master','welcome')).toBeTrue();sub.unsubscribe();
  }));
  it('SSR делает один публичный запрос без личной авторизации и таймера',()=>{
    const service=create('server');const sub=service.state$.subscribe();const request=TestBed.inject(HttpTestingController).expectOne(r=>r.url.endsWith('promotions/publications'));
    expect(request.request.headers.has('Authorization')).toBeFalse();request.flush(batch);sub.unsubscribe();
  });
  it('читает анонсы карточек только на первой странице общего пакета', () => {
    const service = new PromotionPublicationsService(TestBed.inject(HttpClient), TestBed.inject(HttpBackend),
      'server' as unknown as object, document, null, true);
    const http = TestBed.inject(HttpTestingController);
    const offer: HomeCardOffer = {
      masterId: 'master', sourceType: 'giveaway', sourceId: 'contest', title: 'Розыгрыш',
      badge: 'Розыгрыш', path: '/giveaways/contest',
    };
    let result: PublicationBatch | undefined;
    const sub = service.state$.subscribe(value => result = value);
    http.expectOne(r => r.url.endsWith('promotions/publications?includeHomeCardOffers=true'))
      .flush({ ...batch, homeCardOffers: [offer], nextCursor: 'next' });
    http.expectOne(r => r.url.endsWith('promotions/publications?afterId=next')).flush(batch);
    expect(result?.homeCardOffers).toEqual([offer]);
    sub.unsubscribe();
  });
});
