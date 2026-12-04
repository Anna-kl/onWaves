import { catchError, defer, forkJoin, map, of, switchMap } from 'rxjs';
import { PromoMediaKind } from 'src/app/DTO/enums/promoMediaKind';
import { ILandingOffer } from 'src/app/DTO/views/landing/ILandingOffer';
import { IPromoMedia } from 'src/app/DTO/views/landing/IPromoMedia';
import { AlbumsService } from 'src/services/albums.service';
import { toMediaCard } from 'src/helpers/common/media.helpers';
import { FeedMaster, FeedWork, albumWorks } from './media-feed.model';

export function promotionGuide(offer: ILandingOffer, master: FeedMaster, selected: IPromoMedia, items: IPromoMedia[],
  albums: AlbumsService, promoCampaign?: string, services = offer.serviceId ? [offer.serviceId] : [],
  prices?: Record<string, string>) {
  const works = [selected, ...items].map((item): FeedWork => ({
    key: 'promotion:' + item.url, source: 'promotion', master, promoCampaign, prices,
    card: {
      id: offer.id || '', albumId: '', name: offer.title, caption: offer.title, description: offer.description,
      imageUrl: item.url, mediaUrl: item.url, thumbUrl: item.posterUrl || undefined,
      previewUrl: item.posterUrl || null, isVideo: item.kind === PromoMediaKind.Video, serviceIds: services,
    },
  }));
  const more$ = defer(() => albums.getAlbums(master.id)).pipe(switchMap(rows => rows.length ?
    forkJoin(rows.map(album => albums.getImages(album.id).pipe(
      map(images => images.filter(image => image.isPublished !== false).map(image => toMediaCard(image, album.id))),
      catchError(() => of([]))))).pipe(map(items => albumWorks(items.flat(), master))) : of([])),
    catchError(() => of([])));
  return { works, key: works[0].key, title: 'Медиа акции', more$ };
}
