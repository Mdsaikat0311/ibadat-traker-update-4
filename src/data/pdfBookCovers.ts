import hadithFiqhCover from '../assets/images/hadith_fiqh_cover_1796018577273.jpg';
import tawhidAqidahCover from '../assets/images/tawhid_aqidah_cover_1796018577860.jpg';
import duaQuranCover from '../assets/images/dua_quran_cover_1796018578053.jpg';
import sahabaHistoryCover from '../assets/images/sahaba_history_cover_1796018578548.jpg';
import tazkiyahSpiritualCover from '../assets/images/tazkiyah_spiritual_cover_1796018579367.jpg';
import familyEthicsCover from '../assets/images/family_ethics_cover_1796018580390.jpg';

export type BookCoverTheme =
  | 'hadith'
  | 'tawhid'
  | 'dua'
  | 'sahaba'
  | 'tazkiyah'
  | 'ethics';

export const BOOK_COVER_IMAGES: Record<BookCoverTheme, string> = {
  hadith: hadithFiqhCover,
  tawhid: tawhidAqidahCover,
  dua: duaQuranCover,
  sahaba: sahabaHistoryCover,
  tazkiyah: tazkiyahSpiritualCover,
  ethics: familyEthicsCover
};

export function getBookCoverImage(theme?: BookCoverTheme): string {
  return BOOK_COVER_IMAGES[theme || 'hadith'] || hadithFiqhCover;
}
