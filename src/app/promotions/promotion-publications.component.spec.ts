import { TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { BehaviorSubject } from 'rxjs';
import { PromotionPublicationsComponent } from './promotion-publications.component';
import { PromotionPublication, PromotionPublicationsService, PublicationBatch } from '../../services/promotion-publications.service';

describe('Шаблон публикации без веток по мастеру',()=>{
  let state:BehaviorSubject<PublicationBatch>;
  const create=()=>{const fixture=TestBed.createComponent(PromotionPublicationsComponent);fixture.componentInstance.masterId='master';return fixture;};
  const publication=():PromotionPublication=>({id:'p',masterId:'master',masterSlug:'arbitrary-master',sourceType:'welcome_policy',sourceId:'rule',version:1,
    analyticsKey:'publication-p',status:'open',canBook:true,termsUrl:'/static/promotions/p',badgeText:'Купон до 500 ₽',mandatoryTerms:['500 ₽ строго больше 2500 ₽','Для новых клиентов OnWaves.'],
    content:{schemaVersion:1,offer:{offerType:0,title:'Новая программа',description:'Описание из API',isActive:true,sortOrder:0,buttonText:'',benefits:[],actions:[],media:[{kind:0,url:'https://s3.twcstorage.ru/qa/new.png'}]},
      shortTitle:'Новая программа',imageAlt:'Тестовая картинка',priority:1,placements:['profile','services','home_master_card','coupon_popup']},facts:{}});
  beforeEach(async()=>{
    state=new BehaviorSubject<PublicationBatch>({items:[publication()],managedSources:[]});
    await TestBed.configureTestingModule({imports:[PromotionPublicationsComponent,RouterTestingModule],providers:[{provide:PromotionPublicationsService,useValue:{state$:state}}]}).compileComponents();
  });
  it('показывает новый код, медиа, серверный бейдж и обязательные условия',()=>{
    const f=create();f.detectChanges();const el:HTMLElement=f.nativeElement;
    expect(el.textContent).toContain('Новая программа');expect(el.textContent).toContain('Купон до 500 ₽');expect(el.textContent).toContain('строго больше');
    expect(el.querySelector('img')?.getAttribute('src')).toContain('/qa/new.png');
    const changed=publication();changed.content.offer.title='Изменено через API';changed.version=2;state.next({items:[changed],managedSources:[]});f.detectChanges();
    expect(el.textContent).toContain('Изменено через API');expect(el.querySelector('[data-revision]')?.getAttribute('data-revision')).toBe('2');
    state.next({items:[],managedSources:[{masterId:'master',sourceType:'welcome_policy',sourceId:'rule'}]});f.detectChanges();expect(el.querySelector('article')).toBeNull();
  });
  it('ошибка медиа оставляет текст, а пауза убирает запись',()=>{
    const p=publication();p.canBook=false;p.status='policy_paused';state.next({items:[p],managedSources:[]});
    const f=create();f.detectChanges();f.nativeElement.querySelector('img').dispatchEvent(new Event('error'));f.detectChanges();
    expect(f.nativeElement.querySelector('img')).toBeNull();expect(f.nativeElement.textContent).toContain('Новая программа');
    expect(f.nativeElement.querySelector('.publication__button')).toBeNull();
  });
  it('на профиле оставляет совместную акцию в верхнем блоке, а отдельную акцию перед прайсом', () => {
    const shared = publication();
    const servicesOnly = publication();
    servicesOnly.id = 'services-only';
    servicesOnly.content.placements = ['services'];
    state.next({ items: [shared, servicesOnly], managedSources: [] });

    const profile = create();
    const services = create();
    services.componentInstance.placement = 'services';
    services.componentInstance.hideProfileDuplicates = true;
    profile.detectChanges();
    services.detectChanges();

    expect(profile.nativeElement.querySelectorAll('article').length).toBe(1);
    expect(profile.nativeElement.querySelector('article').id).toBe('publication-p');
    expect(services.nativeElement.querySelectorAll('article').length).toBe(1);
    expect(services.nativeElement.querySelector('article').id).toBe('publication-services-only');
  });
  it('компактная карточка даёт отдельную ссылку на соответствующую публикацию',()=>{
    const f=create();f.componentInstance.placement='home_master_card';f.detectChanges();
    expect(f.nativeElement.querySelector('article')).not.toBeNull();expect(f.nativeElement.querySelector('a')?.getAttribute('href')).toBe('/static/promotions/p');
  });
  it('две акции только главной ведут к своим отдельным страницам условий',()=>{
    const a=publication(),b=publication();a.sourceType=b.sourceType='landing_offer';a.sourceId='first';b.sourceId='second';b.id='p2';b.termsUrl='/static/promotions/p2';
    a.content.placements=b.content.placements=['home_master_card'];state.next({items:[a,b],managedSources:[]});
    const f=create();f.componentInstance.placement='home_master_card';f.detectChanges();
    const links=[...f.nativeElement.querySelectorAll('a')].map((link:any)=>link.getAttribute('href'));
    expect(links).toEqual(['/static/promotions/p','/static/promotions/p2']);
    state.next({items:[],managedSources:[]});f.detectChanges();expect(f.nativeElement.querySelector('article')).toBeNull();
  });
  it('неподдерживаемая схема и запрещённое окно не показываются',()=>{
    const f=create();f.componentInstance.placement='coupon_popup';f.detectChanges();expect(f.nativeElement.querySelector('article')).toBeNull();
    const p=publication();p.content.schemaVersion=99;state.next({items:[p],managedSources:[]});f.componentInstance.popupAllowed=true;f.detectChanges();expect(f.nativeElement.querySelector('article')).toBeNull();
  });
  it('показывает последний доступный день для исключительной границы в полночь МСК',()=>{
    const p=publication();p.facts.landing={...p.content.offer,validTo:'2026-12-01T00:00:00+03:00'};
    state.next({items:[p],managedSources:[]});const f=create();f.componentInstance.placement='home_master_card';f.detectChanges();
    // The test runner uses its default English locale; day 30 proves the UTC+3 boundary.
    expect(f.nativeElement.querySelector('.publication__status').textContent).toContain('30 November');
  });
});
