import type { BookCoverTheme } from './pdfBookCovers';

export interface PdfChapterItem {
  title: string;
  page: number;
  subtitle?: string;
}

export interface PdfBook {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  translator?: string;
  fileUrl: string;
  driveUrl?: string;
  driveFileId?: string;
  isCustomDriveBook?: boolean;
  fileSizeLabel?: string;
  coverTheme?: BookCoverTheme;
  folderName: string;
  totalPages: number;
  categoryLabel: string;
  chapters: PdfChapterItem[];
}

export type PdfReaderTheme = 'light' | 'sepia' | 'dark';

export interface PdfReadingProgress {
  page: number;
  totalPages: number;
  updatedAt: number;
  bookmarks: number[];
  theme: PdfReaderTheme;
}

const PDF_PROGRESS_STORAGE_KEY = 'ibadat_pdf_progress_v1';

export const PDF_FOLDER_ORDER = [
  'Big book',
  'মূল ফোল্ডার',
  'Finish',
  'কুরআন ও সালাত অনুধাবন কোর্স',
  'আমার যুক্ত বইসমূহ'
] as const;

const driveBook = (
  id: string,
  driveFileId: string,
  title: string,
  author: string,
  subtitle: string,
  categoryLabel: string,
  coverTheme: BookCoverTheme,
  folderName: string,
  extra?: Partial<PdfBook>
): PdfBook => {
  const driveUrl = `https://drive.google.com/file/d/${driveFileId}/view?usp=sharing`;
  return {
    id,
    title,
    subtitle,
    author,
    fileUrl: driveUrl,
    driveUrl,
    driveFileId,
    coverTheme,
    folderName,
    totalPages: 1,
    categoryLabel,
    chapters: [{ title: 'প্রচ্ছদ ও সূচনা', page: 1, subtitle: `${title} - শুরু` }],
    ...extra
  };
};

export const PDF_BOOKS: PdfBook[] = [
  // ফোল্ডার ১: মূল ফোল্ডার (১৮টি বই)
  driveBook(
    'hisnul_muslim_bn',
    '1UXiJXoaA74rGb94sNx2EmQCzLyx_ztwk',
    'হিসনুল মুসলিম',
    'শাইখ সাঈদ ইবন আলী আল-কাহতানী (রহ.)',
    'কুরআন ও সুন্নাহ থেকে সংকলিত প্রতিদিনের মাসনূন দু‘আ ও যিকিরের প্রামাণ্য গ্রন্থ',
    'দু‘আ ও কুরআন',
    'dua',
    'মূল ফোল্ডার',
    { fileSizeLabel: '২.৭ MB' }
  ),
  driveBook(
    'elm_hasil_ukti',
    '1ULGTGhtFwZw4Q1LqexdbJPqoCIy7dr8P',
    'ইলম হাসিল সম্পর্কে পূর্বসূরীদের উক্তি',
    'সালাফদের ইলমী বাণী সংকলন',
    'দ্বীনি জ্ঞান অর্জনের গুরুত্ব, আদব ও সালাফে সালেহীনদের উক্তি',
    'আকীদাহ ও ইলম',
    'tawhid',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'iman_er_rokonsomuho',
    '1UYIybIhyzRUEW-mz0t7LHeIb3DyUl8RA',
    'ঈমানের রোকনসমূহ',
    'বিশুদ্ধ আকীদাহ সংকলন',
    'ঈমানের ছয়টি স্তম্ভের বিস্তারিত বিবরণ',
    'আকীদাহ ও ইলম',
    'tawhid',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'tawhid_poriciti',
    '1UKv3tmjtAxwf4ic0T5SKig4inXzFGD84',
    'তাওহীদ পরিচিতি',
    'আকীদাহ পরিচিতি সিরিজ',
    'তাওহীদের মৌলিক পরিচিতি ও ব্যাখ্যা',
    'আকীদাহ ও ইলম',
    'tawhid',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'kitabut_tawhid',
    '1UYZXlP60W07UcC_Kf0nhHLknrxLyEfTQ',
    'কিতাবুত তাওহীদ',
    'শাইখুল ইসলাম মুহাম্মদ ইবন আবদুল ওয়াহহাব (রহ.)',
    'তাওহীদের বিশুদ্ধ আকীদাহ ও শিরক থেকে আত্মরক্ষার গ্রন্থ',
    'আকীদাহ ও ইলম',
    'tawhid',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'ali_150',
    '1UrCXPBOLjSiYo8bp1tdoZa5awCcS7H9T',
    'আলী (রা.) ১৫০টি শিক্ষণীয় ঘটনা',
    'সাহাবা জীবনচরিত সিরিজ',
    'হযরত আলী (রা.)-এর জীবনের ১৫০টি শিক্ষণীয় ঘটনা',
    'সাহাবা ও জীবনী',
    'sahaba',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'ahle_hadith_songrami_chetona',
    '1FglfDkkzX18tiH8sFYOQGbr-nTx6rwNP',
    'আহলে হাদিসদের সংগ্রামী চেতনা',
    'ইতিহাস ও ঐতিহ্য সংকলন',
    'সুন্নাহ অনুসরণের ঐতিহাসিক সংগ্রাম ও চেতনা',
    'সাহাবা ও জীবনী',
    'sahaba',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'ayesha_150',
    '1UpSQ6I5XOnBmzkECw-N8XY0UyjVq-NLH',
    'আয়েশা (রা.) ১৫০টি শিক্ষণীয় ঘটনা',
    'সাহাবা জীবনচরিত সিরিজ',
    'উম্মুল মুমিনীন আয়েশা (রা.)-এর ১৫০টি শিক্ষণীয় ঘটনা',
    'সাহাবা ও জীবনী',
    'sahaba',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'kokhono_jhore_jeo_na',
    '1V5sancZzpTRFCBhMPqSbhJ5luosHQaaK',
    'কখনো ঝরে যেও না!',
    'আত্মউন্নয়ন ও ঈমানী প্রেরণা',
    'হতাশা কাটিয়ে ঈমানী দৃঢ়তা অর্জনের বই',
    'আত্মশুদ্ধি',
    'tazkiyah',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'ghure_darao',
    '1UK5Lo7XOjnOZTjIGZUbrKvzpF1ToY0W-',
    'ঘুরে দাঁড়াও',
    'ওয়ায়েল ইব্রাহিম (মিনহাজ মোহাম্মদ)',
    'নতুন ঈমানী জীবন শুরু করার নির্দেশিকা',
    'আত্মশুদ্ধি',
    'tazkiyah',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'char_imamer_jibonkotha',
    '1UzifMumbVdWgysl_cfZ6DhyszrcKXP7z',
    'চার ইমামের জীবনকথা',
    'ইসলামী মনীষী জীবনী',
    'চার মাজহাবের ইমামগণের জীবনী',
    'সাহাবা ও জীবনী',
    'sahaba',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'pornography_nirob_ghatok',
    '1UIPZWGlaV2-pkjw3ENWgczdT9sqx75VN',
    'পর্নোগ্রাফি নীরব ঘাতক',
    'চরিত্র সংরক্ষণ সিরিজ',
    'আসক্তি থেকে মুক্তির বাস্তব গাইড',
    'চরিত্র ও পর্দা',
    'ethics',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'fajar_ar_korbo_na_kaja',
    '1V9u7rduXXnWALUIBRWUDbMphz42vKVuh',
    'ফজর আর করব না কাজা',
    'আমলী দাওয়াহ সংকলন',
    'ফজরের সালাতে নিয়মিত হওয়ার দিকনির্দেশনা',
    'দু‘আ ও কুরআন',
    'dua',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'fiqh_abu_bakr',
    '1VGbU9lkeKW14Q2g3GAk96IWlyYaluA0C',
    'ফিকহে হযরত আবু বকর (রা.)',
    'ইসলামী ফিকহ সংকলন',
    'হযরত আবু বকর (রা.)-এর ফিকহী সিদ্ধান্ত',
    'হাদীস ও ফিকহ',
    'hadith',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'fiqh_usman',
    '1VMXUSjf3bZ7vLSH1RT4qjTmLy0yfvwRA',
    'ফিকহে হযরত ওসমান (রা.)',
    'ইসলামী ফিকহ সংকলন',
    'হযরত ওসমান (রা.)-এর ফিকহী সিদ্ধান্ত',
    'হাদীস ও ফিকহ',
    'hadith',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'mukto_bataser_khoje',
    '1UKoEwos5AiLQrEgx2m2NoNUJECs3loey',
    'মুক্ত বাতাসের খোঁজে',
    'আত্মশুদ্ধি ও দাওয়াহ সংকলন',
    'পবিত্র ও প্রশান্তিময় জীবনের পথে ফিরে আসার গাইড',
    'আত্মশুদ্ধি',
    'tazkiyah',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'jowno_tarona_niyontron',
    '1UKqaF_T9_Qtd1krwCvFQxsWXXDOtZ413',
    'যৌন তাড়না ও তার নিয়ন্ত্রণ',
    'মুহাম্মদ খাইরুল মিনার কাদেরী',
    'ইসলামিক বিধান অনুযায়ী প্রবৃত্তি নিয়ন্ত্রণ',
    'চরিত্র ও পর্দা',
    'ethics',
    'মূল ফোল্ডার'
  ),
  driveBook(
    'shopner_byakhya',
    '1V-mCpUrtnBnFe2gh47If-cUTc8mKpNpO',
    'স্বপ্নের ব্যাখ্যা',
    'কুরআন ও সুন্নাহ ভিত্তিক সংকলন',
    'ইসলামী শরীয়তের আলোকে স্বপ্নের ব্যাখ্যা',
    'আত্মশুদ্ধি',
    'tazkiyah',
    'মূল ফোল্ডার'
  ),

  // ফোল্ডার ২: Big book (৭টি বই - রিয়াদুস সালেহীন ৪ খণ্ড সবার উপরে)
  driveBook(
    'riyadus_salihin_1',
    '1I7mCEUDvvxTGIrbM_fft43XiwyA6ZwAT',
    'রিয়াদুস সালেহীন (১ম খণ্ড)',
    'ইমাম মুহিউদ্দীন আন-নববী (রহ.)',
    'হাদীসে রাসূলের বিশুদ্ধ আমলী সংকলন - ১ম খণ্ড',
    'হাদীস ও ফিকহ',
    'hadith',
    'Big book'
  ),
  driveBook(
    'riyadus_salihin_2',
    '1I0uUD3hRUrQXtNnkp8EWJC8gyPlwkYph',
    'রিয়াদুস সালেহীন (২য় খণ্ড)',
    'ইমাম মুহিউদ্দীন আন-নববী (রহ.)',
    'হাদীসে রাসূলের বিশুদ্ধ আমলী সংকলন - ২য় খণ্ড',
    'হাদীস ও ফিকহ',
    'hadith',
    'Big book'
  ),
  driveBook(
    'riyadus_salihin_3',
    '1HpIfWVBtgFddkiT8tk11u1SrLpxU3ui8',
    'রিয়াদুস সালেহীন (৩য় খণ্ড)',
    'ইমাম মুহিউদ্দীন আন-নববী (রহ.)',
    'হাদীসে রাসূলের বিশুদ্ধ আমলী সংকলন - ৩য় খণ্ড',
    'হাদীস ও ফিকহ',
    'hadith',
    'Big book'
  ),
  driveBook(
    'riyadus_salihin_4',
    '1HjrX7pryQchhMxE0vmWKGfg1ZQEE5ai2',
    'রিয়াদুস সালেহীন (৪র্থ খণ্ড)',
    'ইমাম মুহিউদ্দীন আন-নববী (রহ.)',
    'হাদীসে রাসূলের বিশুদ্ধ আমলী সংকলন - ৪র্থ খণ্ড',
    'হাদীস ও ফিকহ',
    'hadith',
    'Big book'
  ),
  driveBook(
    'fataoya_arkanul_islam',
    '1FbHmtytcE3f4nGamPJ16LARvvH7FawfT',
    'ফাতাওয়া আরকানুল ইসলাম',
    'শাইখ মুহাম্মাদ বিন সালিহ আল-উসাইমীন (রহ.)',
    'আকীদাহ, সালাত, যাকাত, সওম ও হজ্জ বিষয়ক প্রামাণ্য ফাতাওয়া সংকলন',
    'হাদীস ও ফিকহ',
    'hadith',
    'Big book',
    {
      translator: 'অনুবাদ: মুহাঃ আবদুল্লাহ আল কাফী ও মুহাঃ আবদুল্লাহ শাহেদ',
      totalPages: 594,
      chapters: [
        { title: 'প্রচ্ছদ ও পরিচিতি', page: 1, subtitle: 'গ্রন্থ পরিচিতি ও লেখকের সংক্ষিপ্ত জীবনী' },
        { title: 'সূচীপত্র', page: 10, subtitle: 'সম্পূর্ণ বিষয়ভিত্তিক প্রশ্নোত্তর তালিকা' },
        { title: '১. আক্বীদাহ্ বিষয়ক ফাতাওয়া', page: 50, subtitle: 'প্রশ্ন ১ – ১২০ · ঈমান, তাওহীদ ও আকীদা' },
        { title: '২. সলাত ও পবিত্রতা বিষয়ক ফাতাওয়া', page: 246, subtitle: 'প্রশ্ন ১২১ – ৩৫৩ · ওযু, গোসল, আজান ও নামায' },
        { title: '৩. যাকাত বিষয়ক ফাতাওয়া', page: 452, subtitle: 'প্রশ্ন ৩৫৪ – ৩৯১ · নিসাব ও যাকাত বণ্টন' },
        { title: '৪. সওম (রোযা) বিষয়ক ফাতাওয়া', page: 478, subtitle: 'প্রশ্ন ৩৯২ – ৪৪৮ · সিয়াম, তারাবীহ ও ইতিকাফ' },
        { title: '৫. হাজ্জ ও উমরাহ বিষয়ক ফাতাওয়া', page: 524, subtitle: 'প্রশ্ন ৪৪৯ – ৫৩৯ · ইহরাম, তাওয়াফ ও কুরবানী' },
        { title: 'সমাপ্তি ও প্রচ্ছদ', page: 591, subtitle: 'গ্রন্থ সমাপ্তি' }
      ]
    }
  ),
  driveBook(
    'islami_fiqh_1',
    '1DAvbnev-14OrxPlXbJixGq8wh347MuSK',
    'ইসলামী ফিকহ (১ম খণ্ড)',
    'শাইখ মুহাম্মদ বিন ইবরাহিম আত-তুআইজিরী',
    'সহজবোধ্য ইসলামী ফিকহ ও মাসআলা - ১ম খণ্ড',
    'হাদীস ও ফিকহ',
    'hadith',
    'Big book'
  ),
  driveBook(
    'islami_fiqh_2',
    '1D6C3QymUtDV_SS577RQuy05RBVws5cH2',
    'ইসলামী ফিকহ (২য় খণ্ড)',
    'শাইখ মুহাম্মদ বিন ইবরাহিম আত-তুআইজিরী',
    'সহজবোধ্য ইসলামী ফিকহ ও মাসআলা - ২য় খণ্ড',
    'হাদীস ও ফিকহ',
    'hadith',
    'Big book'
  ),

  // ফোল্ডার ৩: Finish (৫টি বই)
  driveBook(
    'rater_salat',
    '1_ajNY-X2zp88fBBGBWK7lObesSlqjiQX',
    'রাতের সালাত',
    'ইসলামী ইবাদত সিরিজ',
    'তাহাজ্জুদ ও কিয়ামুল লাইলের ফযীলত ও পদ্ধতি',
    'দু‘আ ও কুরআন',
    'dua',
    'Finish'
  ),
  driveBook(
    'sura_kahf_bn',
    '1WImoXEHoMDC9pz_FSOO4ovWV-4GzfHlK',
    'সূরা কাহফ',
    'তাফসীর ও শিক্ষা সংকলন',
    'সূরা আল-কাহফের শিক্ষা, তাফসীর ও ফযীলত',
    'দু‘আ ও কুরআন',
    'dua',
    'Finish'
  ),
  driveBook(
    'abu_bakr_150',
    '1VRWoEI7igu69Akvn2Qgs4dBVHNUXGerI',
    'আবু বকর (রা.) ১৫০টি শিক্ষণীয় ঘটনা',
    'সাহাবা জীবনচরিত সিরিজ',
    'হযরত আবু বকর সিদ্দীক (রা.)-এর ১৫০টি ঘটনা',
    'সাহাবা ও জীবনী',
    'sahaba',
    'Finish'
  ),
  driveBook(
    'allahor_pothe_jatra',
    '1V0232DgYGNZRwJD4fQLkwqa-Wt9eETM6',
    'আল্লাহর পথে যাত্রা',
    'হাফেজ ইবনে রজব আল-হাম্বলি (রহ.)',
    'আত্মশুদ্ধি ও আল্লাহর নৈকট্য লাভের পাথেয়',
    'আত্মশুদ্ধি',
    'tazkiyah',
    'Finish'
  ),
  driveBook(
    'purush_o_narir_porda',
    '1Iy8z12wTkVpjlJcaCZwxg1ohCC-fUk9P',
    'পুরুষের পর্দা ও নারীর পর্দা',
    'ইসলামী শালীনতা ও বিধান',
    'নারী ও পুরুষ উভয়ের পর্দা ও শালীনতার বিধান',
    'চরিত্র ও পর্দা',
    'ethics',
    'Finish'
  ),

  // ফোল্ডার ৪: কুরআন ও সালাত অনুধাবন কোর্স (২টি বই)
  driveBook(
    'quran_salah_course_1',
    '19dVVEPXuFsYqUeHHgIKFOoFRd1tnqtNA',
    'কুরআন ও সালাত অনুধাবন (১ম ভাগ)',
    'ড. আবদুল আযীয আবদুর রহীম (অনূদিত)',
    '৫০% কুরআনের শব্দ অনুধাবন কোর্স',
    'দু‘আ ও কুরআন',
    'dua',
    'কুরআন ও সালাত অনুধাবন কোর্স'
  ),
  driveBook(
    'quran_salah_course_2',
    '19fmxjIcbEyDZhj9w4EgaTzM3tjtIDOLr',
    'কুরআন ও সালাত অনুধাবন (২য় ভাগ)',
    'ড. আবদুল আযীয আবদুর রহীম (অনূদিত)',
    '৭০% কুরআনের শব্দ অনুধাবন কোর্স',
    'দু‘আ ও কুরআন',
    'dua',
    'কুরআন ও সালাত অনুধাবন কোর্স'
  )
];

export function toBnDigits(input: number | string): string {
  const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(input).replace(/\d/g, (d) => bn[Number(d)]);
}

export function parsePageInputToNumber(input: string): number {
  const bnMap: Record<string, string> = {
    '০': '0',
    '১': '1',
    '২': '2',
    '৩': '3',
    '৪': '4',
    '৫': '5',
    '৬': '6',
    '৭': '7',
    '৮': '8',
    '৯': '9'
  };
  const normalized = input.replace(/[০-৯]/g, (ch) => bnMap[ch] ?? ch).trim();
  const parsed = parseInt(normalized, 10);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function readAllPdfProgress(): Record<string, PdfReadingProgress> {
  try {
    const raw = localStorage.getItem(PDF_PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAllPdfProgress(map: Record<string, PdfReadingProgress>): void {
  try {
    localStorage.setItem(PDF_PROGRESS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function getPdfReadingProgress(bookId: string, defaultTotalPages = 1): PdfReadingProgress {
  const all = readAllPdfProgress();
  const existing = all[bookId];
  if (existing && typeof existing.page === 'number' && existing.page >= 1) {
    return {
      page: existing.page,
      totalPages: existing.totalPages || defaultTotalPages,
      updatedAt: existing.updatedAt || Date.now(),
      bookmarks: Array.isArray(existing.bookmarks) ? existing.bookmarks : [],
      theme: existing.theme === 'sepia' || existing.theme === 'dark' ? existing.theme : 'light'
    };
  }
  return {
    page: 1,
    totalPages: defaultTotalPages,
    updatedAt: 0,
    bookmarks: [],
    theme: 'light'
  };
}

export function savePdfReadingPage(
  bookId: string,
  page: number,
  totalPages: number
): PdfReadingProgress {
  const all = readAllPdfProgress();
  const prev = getPdfReadingProgress(bookId, totalPages);
  const clampedPage = Math.max(1, Math.min(totalPages || 1, Math.floor(page)));
  const next: PdfReadingProgress = {
    ...prev,
    page: clampedPage,
    totalPages: totalPages || prev.totalPages,
    updatedAt: Date.now()
  };
  all[bookId] = next;
  writeAllPdfProgress(all);
  return next;
}

export function savePdfReaderTheme(bookId: string, theme: PdfReaderTheme): PdfReadingProgress {
  const all = readAllPdfProgress();
  const prev = getPdfReadingProgress(bookId);
  const next: PdfReadingProgress = {
    ...prev,
    theme
  };
  all[bookId] = next;
  writeAllPdfProgress(all);
  return next;
}

export function togglePdfPageBookmark(bookId: string, page: number): PdfReadingProgress {
  const all = readAllPdfProgress();
  const prev = getPdfReadingProgress(bookId);
  const exists = prev.bookmarks.includes(page);
  const bookmarks = exists
    ? prev.bookmarks.filter((p) => p !== page)
    : [...prev.bookmarks, page].sort((a, b) => a - b);
  const next: PdfReadingProgress = {
    ...prev,
    bookmarks
  };
  all[bookId] = next;
  writeAllPdfProgress(all);
  return next;
}
