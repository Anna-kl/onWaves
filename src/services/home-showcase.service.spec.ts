import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HomeFeedItem, HomeMastersLoad, HomeShowcaseService } from './home-showcase.service';

describe('Главная: список мастеров', () => {
  let service: HomeShowcaseService;
  let http: HttpTestingController;
  let load: HomeMastersLoad;
  const row = (n: number, extras = {}) => ({
    id: String(n).padStart(3, '0'), link: 'master-' + n, name: 'Мастер ' + n,
    city: null, address: null, group: 'other', category: null, avatarUrl: null,
    bookingEnabled: false, ...extras,
  });
  const batch = Array.from({ length: 12 }, (_, i) => row(i + 1));
  const page = (after: string | null = null) => http.expectOne(
    req => req.url.endsWith('/profiles/home-masters') && req.params.get('after') === after);

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(HomeShowcaseService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('читает цену выбранной основной услуги из API и сохраняет «от»', () => {
    let price: any;
    service.getMinPrice('ceiling-master', undefined, ['Основной потолок']).subscribe(value => price = value);
    http.expectOne(req => req.url.endsWith('/services/without-group/ceiling-master')).flush([
      { name: 'Монтаж на высоте', price: {isRange:true,startRange:90,priceUnit:3},paymentForType:0 },
      { name: 'Основной потолок', price: {isRange:true,startRange:1150,priceUnit:3},paymentForType:0 },
    ]);
    http.expectOne(req => req.url.endsWith('/services/groups/ceiling-master')).flush([]);
    expect(price.value).toBe(1150);
    expect(price.text).toContain('от 1 150');
    expect(price.text).toContain('/м²');
  });

  it('не подменяет отсутствующую основную услугу дешёвой дополнительной работой', () => {
    let price: any = 'pending';
    service.getMinPrice('ceiling-master', undefined, ['Основной потолок']).subscribe(value => price = value);
    http.expectOne(req => req.url.endsWith('/services/without-group/ceiling-master')).flush([
      { name: 'Монтаж на высоте', price: {isRange:true,startRange:90,priceUnit:3},paymentForType:0 },
    ]);
    http.expectOne(req => req.url.endsWith('/services/groups/ceiling-master')).flush([]);
    expect(price).toBeNull();
  });

  it('читает все страницы и показывает новые карточки без дублирования и чужих данных', () => {
    const sub = service.getMastersLoad().subscribe(value => load = value);
    page().flush({ items: batch, nextCursor: '012' });
    page('012').flush({ items: [batch[11], row(13, { link: 'soblazn_ozery', name: 'Соблазн', city: 'Озёры', group: 'beauty', bookingEnabled: true }),
      row(14, { link: null, name: null })], nextCursor: null });
    expect(load.kind).toBe('loaded');
    expect(load.masters.length).toBe(14);
    expect(load.masters[12]).toEqual(jasmine.objectContaining({
      title: 'Соблазн', place: 'Озёры', link: 'soblazn_ozery', group: 'beauty', bookingEnabled: true, showPromo: true,
    }));
    expect(load.masters[13]).toEqual(jasmine.objectContaining({
      link: '014', group: 'other', title: 'Мастер OnWaves', category: '', place: '', bookingEnabled: false,
      tags: [], avatar: null,
    }));
    expect(load.masters[13].priceText).toBeUndefined();
    sub.unsubscribe();
  });

  it('сохраняет первую страницу и повторяет запрос с курсора отказавшей страницы', () => {
    const sub = service.getMastersLoad().subscribe(value => load = value);
    page().flush({ items: batch, nextCursor: '012' });
    page('012').flush(null, { status: 503, statusText: 'Unavailable' });
    expect(load.kind).toBe('error');
    expect(load.masters.length).toBe(12);
    service.retryMasters();
    expect(load.kind).toBe('loading');
    expect(load.masters.length).toBe(12);
    page('012').flush({ items: [row(13)], nextCursor: null });
    expect(load.kind).toBe('loaded');
    expect(load.masters.length).toBe(13);
    sub.unsubscribe();
  });

  it('обновляет состав при повторном входе и разделяет пустую выдачу и отказ API', () => {
    const first = service.getMastersLoad().subscribe(value => load = value);
    page().flush({ items: [row(1)], nextCursor: null });
    expect(load.masters.length).toBe(1);
    first.unsubscribe();
    const second = service.getMastersLoad().subscribe(value => load = value);
    page().flush({ items: [], nextCursor: null });
    expect(load).toEqual({ kind: 'loaded', masters: [] });
    second.unsubscribe();
    const third = service.getMastersLoad().subscribe(value => load = value);
    page().flush(null, { status: 404, statusText: 'Not Found' });
    expect(load).toEqual({ kind: 'error', masters: [] });
    third.unsubscribe();
  });

  it('показывает альбомы из API и не пускает медицинские обещания в ленту', () => {
    const sub = service.getMastersLoad().subscribe(value => load = value);
    page().flush({ items: [row(1, { link: 'mary', category: 'Шугаринг' }), row(2, { link: 'new-master' })], nextCursor: null });
    const mary = load.masters[0];
    expect(mary.showPromo).toBeTrue();
    expect(mary.category).toBe('Шугаринг');
    expect(mary.feedAlbums).toBeUndefined();
    const newMaster = load.masters[1];
    expect(newMaster.hasCardDetails).toBeTrue();
    let items: HomeFeedItem[] = [];
    service.getFeed(load.masters).subscribe(value => items = value);
    http.expectOne(req => req.url.includes('posts-profile/001')).flush([]);
    http.expectOne(req => req.url.endsWith('/albums/001')).flush([
      { id: 'approved', name: 'Депиляция', countImages: 1 },
      { id: 'other', name: 'Другой альбом', countImages: 1 },
    ]);
    http.expectOne(req => req.url.endsWith('/albums/image/approved')).flush([
      { id: 'mary-work', url: '/mary.jpg', dateCreated: '2026-11-18T00:00:00Z' },
    ]);
    http.expectOne(req => req.url.endsWith('/albums/image/other')).flush([
      { id: 'other-work', url: '/other.jpg', dateCreated: '2026-11-17T00:00:00Z' },
    ]);
    http.expectOne(req => req.url.includes('posts-profile/002')).flush([
      { id: 'blocked-post', title: 'Лазер', dateCreated: '2026-11-22T00:00:00Z' },
    ]);
    http.expectOne(req => req.url.endsWith('/albums/002')).flush([
      { id: 'new-album', name: 'Портфолио', countImages: 1 },
    ]);
    http.expectOne(req => req.url.endsWith('/albums/image/new-album')).flush([
      { id: 'new-work', url: '/new.jpg', dateCreated: '2026-11-21T00:00:00Z' },
    ]);
    expect(items.map(item => [item.id, item.master.link])).toEqual([
      ['new-work', 'new-master'], ['mary-work', 'mary'], ['other-work', 'mary'],
    ]);
    sub.unsubscribe();
  });

  it('перечитывает работы при повторной загрузке для того же состава мастеров', () => {
    const sub = service.getMastersLoad().subscribe(value => load = value);
    page().flush({ items: [row(1, { link: 'mary' })], nextCursor: null });

    let items: HomeFeedItem[] = [];
    service.getFeed(load.masters).subscribe(value => items = value);
    http.expectOne(req => req.url.includes('posts-profile/001')).flush([]);
    http.expectOne(req => req.url.endsWith('/albums/001')).flush([]);
    expect(items).toEqual([]);

    service.getFeed(load.masters).subscribe(value => items = value);
    http.expectOne(req => req.url.includes('posts-profile/001')).flush([
      { id: 'new-post', title: 'Новая работа', dateCreated: '2026-11-22T00:00:00Z' },
    ]);
    http.expectOne(req => req.url.endsWith('/albums/001')).flush([]);
    expect(items.map(item => item.id)).toEqual(['new-post']);
    sub.unsubscribe();
  });
});
