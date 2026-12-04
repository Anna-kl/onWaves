import { MediaCard } from 'src/helpers/common/media.helpers';
import { Service } from 'src/app/DTO/classes/services/Service';

export interface FeedMaster {
  id: string;
  slug?: string;
  name?: string;
  city?: string;
  canBook: boolean;
}

export interface FeedFrame {
  url: string;
  video: boolean;
  poster?: string;
  caption?: string;
}

export interface FeedWork {
  key: string;
  source: 'album' | 'promotion' | 'post';
  card: MediaCard;
  master: FeedMaster;
  discussionId?: string;
  promoCampaign?: string;
  prices?: Record<string, string>;
  frames?: FeedFrame[];
  services?: Service[];
}

export interface FeedNavigation {
  action: 'book' | 'profile' | 'services' | 'view-service';
  work?: FeedWork;
  service?: Service;
  replaceHistoryEntry?: boolean;
}

export function albumWorks(cards: readonly MediaCard[], master: FeedMaster, services?: Service[]): FeedWork[] {
  return cards.filter(card => !!card.imageUrl).map(card => ({
    key: 'album:' + card.id,
    source: 'album',
    card, master, services,
    discussionId: card.albumId ? card.id : undefined,
  }));
}

export function uniqueWorks(works: readonly FeedWork[]): FeedWork[] {
  const keys = new Set<string>();
  const urls = new Set<string>();
  return works.filter(work => {
    const url = work.card.imageUrl;
    if (!url || keys.has(work.key)) return false;
    const resource = work.master.id + '\u0000' + url;
    if (work.source !== 'post' && urls.has(resource)) return false;
    keys.add(work.key);
    if (work.source !== 'post') urls.add(resource);
    return true;
  });
}

export function framesOf(work: FeedWork): FeedFrame[] {
  if (work.frames?.length) return work.frames;
  return work.card.imageUrl ? [{
    url: work.card.imageUrl,
    video: work.card.isVideo,
    poster: work.card.thumbUrl,
    caption: work.card.caption || undefined,
  }] : [];
}
