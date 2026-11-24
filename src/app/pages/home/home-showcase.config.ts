/** Группы витрины приходят с `profiles/home-masters`. Подписи не зашиты по slug. */
export type HomeGroup = 'beauty' | 'home' | 'other';
export const HOME_GROUPS: HomeGroup[] = ['beauty', 'home', 'other'];

export const HOME_GROUP_LABEL: Record<HomeGroup, string> = {
  beauty: 'Красота',
  home: 'Для дома',
  other: 'Другие услуги',
};

/**
 * Страховка ленты от медицинских обещаний без лицензии. Обычную услугу мастера
 * этим списком не прячем: показ альбома и акции решает API.
 */
export const HOME_FEED_STOP_WORDS =
  /космет|пациент|омолож|мезо|лазер|инъекц|лечен/i;
