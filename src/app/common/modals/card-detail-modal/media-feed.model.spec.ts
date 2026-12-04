import { MediaCard } from 'src/helpers/common/media.helpers';
import { albumWorks, FeedMaster, framesOf, uniqueWorks } from './media-feed.model';

describe('Media feed sources', () => {
  const master: FeedMaster = { id: 'master', slug: 'example', canBook: false };
  const card = (id: string, url: string): MediaCard => ({
    id, albumId: 'album', imageUrl: url, mediaUrl: url, previewUrl: null, isVideo: false, caption: null, name: '',
  });

  it('keeps the selected promo asset first and does not use its offer ID for discussion', () => {
    const [album] = albumWorks([card('image-id', '/work.webp')], master);
    const promo = { ...album, source: 'promotion' as const, key: 'promotion:/work.webp',
      card: card('offer-id', '/work.webp'), discussionId: undefined };
    expect(uniqueWorks([promo, album])).toEqual([promo]);
    expect(promo.discussionId).toBeUndefined();
    expect(album.discussionId).toBe('image-id');
  });

  it('preserves separate post discussions and uses explicit frames only', () => {
    const [album] = albumWorks([card('photo', '/work.webp')], master);
    const one = { ...album, source: 'post' as const, key: 'post:one', discussionId: 'one' };
    const two = { ...one, key: 'post:two', discussionId: 'two' };
    expect(uniqueWorks([one, two]).map(work => work.discussionId)).toEqual(['one', 'two']);
    expect(framesOf(album)).toEqual([{ url: '/work.webp', video: false, poster: undefined, caption: undefined }]);
    expect(framesOf({ ...album, frames: [{ url: '/b.webp', video: false, caption: 'Подтверждённый кадр' }] })[0].caption)
      .toBe('Подтверждённый кадр');
  });

  it('keeps separate masters when they use the same media URL', () => {
    const [first] = albumWorks([card('first', '/work.webp')], master);
    const [second] = albumWorks([card('second', '/work.webp')], { ...master, id: 'other-master' });
    expect(uniqueWorks([first, second])).toEqual([first, second]);
  });
});
