import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { RouterModule } from '@angular/router';
import { CommonComponentsModule } from '../common/common.module';
import { GiveawayFeaturedPostComponent } from '../giveaways/giveaway-featured-post.component';
import { PromotionPublication, PromotionPublicationsService, PublicationBatch } from '../../services/promotion-publications.service';
import { formatRub } from '../../helpers/common/welcome-coupon';
import { PromoActionKind } from '../DTO/enums/promoActionKind';
import { IPromoAction } from '../DTO/views/landing/IPromoAction';
import { ILandingOffer } from '../DTO/views/landing/ILandingOffer';

const PUBLICATION_LIMIT = 20;

@Component({selector:'app-promotion-publications',standalone:true,
  imports:[CommonModule,RouterModule,CommonComponentsModule,GiveawayFeaturedPostComponent],
  templateUrl:'./promotion-publications.component.html',styleUrls:['./promotion-publications.component.scss']})
export class PromotionPublicationsComponent {
  @Input() placement='profile';
  @Input() masterId:string|null|undefined=null;
  @Input() popupAllowed=false;
  @Input() handleActions=false;
  @Input() publicationId:string|null=null;
  @Input() hideProfileDuplicates = false;
  @Output() choose=new EventEmitter<void>();
  @Output() closed=new EventEmitter<void>();
  @Output() actionClick=new EventEmitter<{offer:ILandingOffer;action:IPromoAction}>();
  readonly state$=this.publications.state$;
  readonly rub=formatRub;
  imageErrors=new Set<string>();
  videoErrors=new Set<string>();
  constructor(private publications:PromotionPublicationsService){}
  get compact():boolean{return this.placement==='home_master_card'||this.placement==='catalog_master_card';}
  items(state: PublicationBatch): PromotionPublication[] {
    const profileIds = this.hideProfileDuplicates
      ? new Set(this.matchingItems(state, 'profile').slice(0, PUBLICATION_LIMIT).map(p => p.id))
      : null;
    return this.matchingItems(state, this.placement)
      .filter(p => !profileIds?.has(p.id))
      .slice(0, this.placement === 'home_featured' ? 1 : PUBLICATION_LIMIT);
  }

  private matchingItems(state: PublicationBatch, placement: string): PromotionPublication[] {
    if (placement === 'terms' ? !this.publicationId : !['home_featured', 'home', 'conditions'].includes(placement) && !this.masterId) return [];
    return state.items.filter(p => p.content?.schemaVersion === 1
      && (placement === 'conditions' ? p.sourceType.startsWith('welcome_') : placement === 'terms' || p.content.placements.includes(placement))
      && (!this.masterId || p.masterId === this.masterId)
      && (!this.publicationId || p.id === this.publicationId)
      && (placement !== 'coupon_popup' || this.popupAllowed && p.canBook));
  }
  chooseDefault(event:Event):void {
    if(this.placement==='coupon_popup'){event.preventDefault();this.choose.emit();this.closed.emit();}
  }
  image(p:PromotionPublication):string|null{return p.content.offer.media?.find(m=>m.kind===0)?.url||p.content.offer.imageUrl||null;}
  gallery(p:PromotionPublication):string[]{
    return [...(p.content.offer.media??[]).filter(m=>m.kind===0).map(m=>m.url),...(p.content.offer.galleryUrls??[])].filter((url,index,all)=>all.indexOf(url)===index&&url!==this.image(p));
  }
  video(p:PromotionPublication){return p.content.offer.media?.find(m=>m.kind===1);}
  badge(p:PromotionPublication):string {
    return p.badgeText;
  }
  compactPath(p:PromotionPublication):string|string[] {
    return p.termsUrl;
  }
  deadline(p:PromotionPublication):number|null {
    const end=p.facts.landing?.validTo||p.facts.seats?.endsAt||p.facts.welcome?.campaign?.endsAt;
    const instant=end?Date.parse(end):NaN;
    // API end boundaries are exclusive; midnight belongs to the previous offer day.
    return Number.isFinite(instant)?instant-1:null;
  }
  status(p:PromotionPublication):string {
    const seats=p.facts.seats;
    if(p.facts.giveaway?.phase==='scheduled')return 'Скоро начнётся';
    if(p.facts.giveaway?.phase==='active')return 'Приём заявок открыт';
    if(p.status==='open'&&!p.canBook)return 'На этой странице запись недоступна';
    if(p.status==='policy_not_started'||p.status==='campaign_not_started')return 'Скоро начнётся';
    if(seats?.closedReason==='not_started')return 'Скоро начнётся';
    if(seats&&p.status==='open')return `Осталось ${seats.seatsLeft} из ${seats.seatsLimit} мест`;
    if(p.status==='open')return 'Доступно';
    return p.status==='results_published'?'Итоги опубликованы':p.status==='awaiting_results'?'Приём заявок завершён':'Предложение сейчас недоступно';
  }
  homeVkPost(p: PromotionPublication): string | null {
    const url = p.sourceType === 'giveaway' ? p.facts.giveaway?.vkPostUrl : null;
    return this.placement === 'home' && url && /^https:\/\/(?:m\.)?vk\.(?:ru|com)\/wall-?\d+_\d+$/.test(url) ? url : null;
  }
  bookQuery(p:PromotionPublication,action?:IPromoAction):Record<string,string> {
    const query:Record<string,string>={};const id=action?.serviceId||p.content.offer.serviceId;
    if(id)query['serviceId']=id;
    if(p.facts.seats)query['promoCampaign']=p.facts.seats.code;
    return query;
  }
  act(p:PromotionPublication,action:IPromoAction,event:Event):void {
    if(this.placement==='coupon_popup'){event.preventDefault();this.choose.emit();this.closed.emit();}
    else if(this.handleActions&&action.kind===PromoActionKind.Calculator){event.preventDefault();this.actionClick.emit({offer:p.content.offer,action});}
  }
  actionPath(p:PromotionPublication,action:IPromoAction):string[] {
    return action.kind===PromoActionKind.Calculator?['/',p.masterSlug]:['/',p.masterSlug,'choose-service'];
  }
}
