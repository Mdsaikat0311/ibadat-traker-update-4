import React, { useState, useCallback, useEffect } from 'react';
import {
  BookOpen,
  NotebookText,
  Trash2,
  Lock,
  Library,
  Download,
  CheckCircle2,
  Plus,
  Loader2,
  Link2,
  AlertCircle,
  X,
  Search,
  FolderOpen,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { DuaNote } from '../types/ibadat';
import { CustomAlertDialog } from '../components/dialogs/CustomAlertDialog';
import {
  PDF_BOOKS,
  PDF_FOLDER_ORDER,
  PdfBook,
  PdfReadingProgress,
  getPdfReadingProgress,
  toBnDigits
} from '../data/pdfBooksData';
import { getBookCoverImage } from '../data/pdfBookCovers';
import { PdfBookReaderModal } from '../components/pdf/PdfBookReaderModal';
import {
  DownloadedPdfMeta,
  addCustomDriveBook,
  deleteDownloadedPdfData,
  downloadBookPdfToApp,
  formatBytesBn,
  getAllDownloadedPdfMetaMap,
  getCustomPdfBooks,
  getExternalBookViewUrl,
  getInAppPreviewUrl,
  isCordovaOrLocalFileRuntime,
  removeCustomPdfBook
} from '../services/pdfStorageService';
import { useBackHandler } from '../services/backNavigationService';

interface NotesScreenProps {
  duaNotes: DuaNote[];
  onAddNote: (title: string, text: string) => void;
  onDeleteNote: (id: string) => void;
  onOpenNoteDetail?: (note: DuaNote) => void;
}

export const NotesScreen: React.FC<NotesScreenProps> = ({
  duaNotes,
  onAddNote,
  onDeleteNote
}) => {
  const [titleInput, setTitleInput] = useState('');
  const [textInput, setTextInput] = useState('');
  const [noteToDelete, setNoteToDelete] = useState<{ id: string; title: string } | null>(null);

  const [customPdfBooks, setCustomPdfBooks] = useState<PdfBook[]>(() => getCustomPdfBooks());
  const allPdfBooks = React.useMemo(
    () => [...PDF_BOOKS, ...customPdfBooks],
    [customPdfBooks]
  );

  const [activePdfSession, setActivePdfSession] = useState<{
    book: PdfBook;
    mode: 'offline' | 'online_preview';
  } | null>(null);
  const [downloadedMetaMap, setDownloadedMetaMap] = useState<Record<string, DownloadedPdfMeta>>({});
  const [downloadingMap, setDownloadingMap] = useState<
    Record<string, { pct: number; loadedBytes: number; totalBytes?: number }>
  >({});
  const [downloadErrorMap, setDownloadErrorMap] = useState<Record<string, string>>({});

  // Add Google Drive public book form state
  const [showAddDriveForm, setShowAddDriveForm] = useState(false);
  const [driveTitleInput, setDriveTitleInput] = useState('');
  const [driveAuthorInput, setDriveAuthorInput] = useState('');
  const [driveLinkInput, setDriveLinkInput] = useState('');
  const [driveFormError, setDriveFormError] = useState<string | null>(null);

  // Collapse to top 4 books by default, expand all folders on "Show All Books"
  const [showAllBooks, setShowAllBooks] = useState(false);

  // Search and folder filter for the PDF books section
  const [bookSearchQuery, setBookSearchQuery] = useState('');
  const [selectedBookCategory, setSelectedBookCategory] = useState<string>('সব');

  useBackHandler(() => {
    if (noteToDelete) {
      setNoteToDelete(null);
      return true;
    }
    if (showAddDriveForm) {
      setShowAddDriveForm(false);
      return true;
    }
    if (selectedBookCategory !== 'সব') {
      setSelectedBookCategory('সব');
      return true;
    }
    return false;
  }, true);

  const bookCategories = React.useMemo(() => {
    const folders = PDF_FOLDER_ORDER.filter((folder) =>
      allPdfBooks.some((b) => b.folderName === folder)
    );
    return ['সব', 'ডাউনলোডকৃত', ...folders];
  }, [allPdfBooks]);

  const filteredPdfBooks = React.useMemo(() => {
    const q = bookSearchQuery.trim().toLowerCase();
    return allPdfBooks.filter((book) => {
      if (selectedBookCategory === 'ডাউনলোডকৃত') {
        if (!downloadedMetaMap[book.id]) return false;
      } else if (selectedBookCategory !== 'সব' && book.folderName !== selectedBookCategory) {
        return false;
      }
      if (!q) return true;
      return (
        book.title.toLowerCase().includes(q) ||
        book.folderName.toLowerCase().includes(q) ||
        book.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [allPdfBooks, bookSearchQuery, selectedBookCategory, downloadedMetaMap]);

  const groupedBooksByFolder = React.useMemo(() => {
    const groups: Array<{ folderName: string; books: PdfBook[] }> = [];
    const seen = new Set<string>();

    for (const folder of PDF_FOLDER_ORDER) {
      const books = filteredPdfBooks.filter((b) => b.folderName === folder);
      if (books.length > 0) {
        groups.push({ folderName: folder, books });
        seen.add(folder);
      }
    }

    for (const book of filteredPdfBooks) {
      if (!seen.has(book.folderName)) {
        seen.add(book.folderName);
        groups.push({
          folderName: book.folderName,
          books: filteredPdfBooks.filter((b) => b.folderName === book.folderName)
        });
      }
    }

    return groups;
  }, [filteredPdfBooks]);

  const visibleFolderGroups = React.useMemo(() => {
    if (showAllBooks) return groupedBooksByFolder;
    const firstGroup = groupedBooksByFolder[0];
    if (!firstGroup) return [];
    return [{ folderName: firstGroup.folderName, books: firstGroup.books.slice(0, 4) }];
  }, [showAllBooks, groupedBooksByFolder]);

  const [pdfProgressMap, setPdfProgressMap] = useState<Record<string, PdfReadingProgress>>(() => {
    const initial: Record<string, PdfReadingProgress> = {};
    [...PDF_BOOKS, ...getCustomPdfBooks()].forEach((b) => {
      initial[b.id] = getPdfReadingProgress(b.id, b.totalPages);
    });
    return initial;
  });

  const refreshDownloadedMeta = useCallback(async () => {
    const meta = await getAllDownloadedPdfMetaMap();
    setDownloadedMetaMap(meta);
  }, []);

  useEffect(() => {
    refreshDownloadedMeta();
  }, [refreshDownloadedMeta]);

  const handlePdfProgressUpdate = useCallback((bookId: string, progress: PdfReadingProgress) => {
    setPdfProgressMap((prev) => ({
      ...prev,
      [bookId]: progress
    }));
  }, []);

  const handleOpenOrDownloadBook = useCallback(
    async (book: PdfBook) => {
      if (downloadingMap[book.id]) return;

      // If already downloaded inside app, open offline PDF reader immediately
      if (downloadedMetaMap[book.id]) {
        setActivePdfSession({ book, mode: 'offline' });
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setDownloadErrorMap((prev) => ({
          ...prev,
          [book.id]: 'ইন্টারনেট সংযোগ বন্ধ রয়েছে। ইন্টারনেট চালু করে আবার চেষ্টা করুন।'
        }));
        return;
      }

      // Otherwise try downloading into app storage first, then open preview automatically
      setDownloadErrorMap((prev) => {
        const copy = { ...prev };
        delete copy[book.id];
        return copy;
      });
      setDownloadingMap((prev) => ({
        ...prev,
        [book.id]: { pct: 0, loadedBytes: 0 }
      }));

      try {
        await downloadBookPdfToApp(book, (pct, loadedBytes, totalBytes) => {
          setDownloadingMap((prev) => ({
            ...prev,
            [book.id]: { pct, loadedBytes, totalBytes }
          }));
        });

        await refreshDownloadedMeta();
        setDownloadingMap((prev) => {
          const copy = { ...prev };
          delete copy[book.id];
          return copy;
        });

        // Open offline PDF.js reader immediately after download completes
        setActivePdfSession({ book, mode: 'offline' });
      } catch (err: any) {
        setDownloadingMap((prev) => {
          const copy = { ...prev };
          delete copy[book.id];
          return copy;
        });

        const msg = String(err?.message || '');
        const isHardInvalidOrMissing = /ফোল্ডারের লিংক|HTTP 404/i.test(msg);
        const previewUrl = getInAppPreviewUrl(book);

        // In Cordova/WebView where Sec-Fetch-Site: cross-site blocks Google Drive CORS binary fetch,
        // seamlessly open the book inside our in-app Google Drive PDF Reader instead of blocking with an error
        if (!isHardInvalidOrMissing && previewUrl && isCordovaOrLocalFileRuntime()) {
          setActivePdfSession({ book, mode: 'online_preview' });
          return;
        }

        setDownloadErrorMap((prev) => ({
          ...prev,
          [book.id]:
            msg ||
            'বইটি ডাউনলোড করা যায়নি। অনুগ্রহ করে পাবলিক গুগল ড্রাইভ লিংক যাচাই করুন।'
        }));
      }
    },
    [downloadingMap, downloadedMetaMap, refreshDownloadedMeta]
  );

  const handleAddDriveBookSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setDriveFormError(null);
    if (!driveTitleInput.trim()) {
      setDriveFormError('অনুগ্রহ করে বইয়ের নাম লিখুন।');
      return;
    }
    if (!driveLinkInput.trim()) {
      setDriveFormError('অনুগ্রহ করে গুগল ড্রাইভের পাবলিক লিংক দিন।');
      return;
    }

    try {
      const added = addCustomDriveBook({
        title: driveTitleInput,
        author: driveAuthorInput,
        driveLink: driveLinkInput
      });
      setCustomPdfBooks(getCustomPdfBooks());
      setDriveTitleInput('');
      setDriveAuthorInput('');
      setDriveLinkInput('');
      setShowAddDriveForm(false);
      // Immediately start downloading and open preview once added
      handleOpenOrDownloadBook(added);
    } catch (err: any) {
      setDriveFormError(err?.message || 'সঠিক গুগল ড্রাইভ পাবলিক লিংক দিন।');
    }
  };

  const handleRemoveOfflineOrCustomBook = async (
    e: React.MouseEvent,
    book: PdfBook
  ) => {
    e.stopPropagation();
    if (book.isCustomDriveBook) {
      const next = await removeCustomPdfBook(book.id);
      setCustomPdfBooks(next);
    } else {
      await deleteDownloadedPdfData(book.id);
    }
    await refreshDownloadedMeta();
  };

  const manualNotes = React.useMemo(() => {
    const map = new Map<string, DuaNote>();
    duaNotes.forEach((n) => {
      if (n && n.id && !n.isAuto && !n.id.startsWith('auto_')) {
        map.set(n.id, n);
      }
    });
    return Array.from(map.values());
  }, [duaNotes]);

  const autoNotes = React.useMemo(() => {
    const map = new Map<string, DuaNote>();
    duaNotes.forEach((n) => {
      if (n && n.id && (n.isAuto || n.id.startsWith('auto_'))) {
        map.set(n.id, n);
      }
    });
    return Array.from(map.values());
  }, [duaNotes]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    onAddNote(titleInput, textInput);
    setTitleInput('');
    setTextInput('');
  };

  const renderNoteCard = (note: DuaNote) => {
    const isAutoNote = note.isAuto || note.id.startsWith('auto_');

    return (
      <div
        key={note.id}
        className="w-full rounded-2xl border border-teal-300 bg-white px-4 py-3 shadow-xs"
      >
        <div className="flex justify-between items-center mb-1.5">
          <span className="font-bold text-gray-800 text-[16px] truncate pr-2">
            {isAutoNote ? 'স্বয়ংক্রিয় নোট' : (note.title || note.date)}
          </span>

          {isAutoNote ? (
            <span title="মুছে ফেলা যাবে না">
              <Lock className="w-4 h-4 text-gray-400 shrink-0" />
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setNoteToDelete({ id: note.id, title: note.title || 'নোটটি' })}
              className="shrink-0 text-red-500 hover:text-red-700 p-1 rounded-full hover:bg-red-50 transition cursor-pointer"
              title="মুছে ফেলুন"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="text-gray-700 text-sm leading-relaxed whitespace-pre-wrap">
          {note.text}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 pb-20">
      {/* New Note Form */}
      <div className="bg-white p-4 rounded-xl shadow-xs border border-gray-200">
        <h2 className="text-sm font-bold text-gray-700 mb-2">নতুন নোট লিখুন</h2>
        <form onSubmit={handleSubmit}>
          <input
            type="text"
            id="new-note-head-input"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            className="w-full p-2.5 mb-2 border border-gray-200 rounded-lg bg-gray-50 focus:bg-white focus:ring-1 focus:ring-teal-500 focus:outline-hidden text-sm text-gray-800 placeholder-gray-400"
            placeholder="হেড/শিরোনাম (ঐচ্ছিক)"
          />
          <textarea
            id="new-note-input"
            rows={2}
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            className="w-full p-2.5 border border-gray-200 rounded-lg bg-gray-50 focus:bg-white focus:ring-1 focus:ring-teal-500 focus:outline-hidden text-sm text-gray-800 placeholder-gray-400 resize-none"
            placeholder="এখানে লিখুন..."
          />
          <div className="flex justify-end mt-2 pt-1">
            <button
              type="submit"
              className="px-4 py-1.5 bg-teal-600 text-white text-xs rounded-md hover:bg-teal-700 transition font-medium shadow-xs cursor-pointer"
            >
              সেভ করুন
            </button>
          </div>
        </form>
      </div>

      {/* Dedicated Important Hadith & Islamic PDF Books Section */}
      <div className="pt-1">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h2 className="text-base font-bold text-gray-800 flex items-center min-w-0">
            <Library className="w-4 h-4 mr-2 text-emerald-700 shrink-0" />
            <span className="truncate">
              গুরুত্বপূর্ণ হাদিস ও পিডিএফ বইসমূহ ({toBnDigits(allPdfBooks.length)})
            </span>
          </h2>

          <button
            type="button"
            onClick={() => {
              setDriveFormError(null);
              setShowAddDriveForm((prev) => !prev);
            }}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold transition cursor-pointer"
          >
            {showAddDriveForm ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>বন্ধ</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>ড্রাইভ লিংক</span>
              </>
            )}
          </button>
        </div>

        {/* Inline Google Drive Public Link Form */}
        {showAddDriveForm && (
          <form
            onSubmit={handleAddDriveBookSubmit}
            className="mb-3 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2.5"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
              <Link2 className="w-3.5 h-3.5 text-emerald-700" />
              <span>গুগল ড্রাইভ পাবলিক পিডিএফ বই যোগ করুন</span>
            </div>

            <input
              type="text"
              value={driveTitleInput}
              onChange={(e) => setDriveTitleInput(e.target.value)}
              placeholder="বইয়ের নাম লিখুন (যেমন: রাহীকুল মাখতূম)"
              className="w-full px-3 py-2 text-xs rounded-xl bg-white border border-emerald-200 text-gray-800 placeholder-gray-400 focus:outline-none focus:border-emerald-500"
            />

            <input
              type="text"
              value={driveAuthorInput}
              onChange={(e) => setDriveAuthorInput(e.target.value)}
              placeholder="লেখক / সংকলক (ঐচ্ছিক)"
              className="w-full px-3 py-2 text-xs rounded-xl bg-white border border-emerald-200 text-gray-800 placeholder-gray-400 focus:outline-none focus:border-emerald-500"
            />

            <input
              type="url"
              value={driveLinkInput}
              onChange={(e) => setDriveLinkInput(e.target.value)}
              placeholder="গুগল ড্রাইভ পাবলিক লিংক (https://drive.google.com/file/d/...)"
              className="w-full px-3 py-2 text-xs rounded-xl bg-white border border-emerald-200 text-gray-800 placeholder-gray-400 focus:outline-none focus:border-emerald-500"
            />

            {driveFormError && (
              <p className="text-[11px] text-red-600 font-medium flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{driveFormError}</span>
              </p>
            )}

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[10px] text-emerald-800/80">
                ড্রাইভ লিংক অবশ্যই Public (Anyone with the link) হতে হবে
              </span>
              <button
                type="submit"
                className="shrink-0 px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition cursor-pointer shadow-xs"
              >
                যুক্ত ও ডাউনলোড
              </button>
            </div>
          </form>
        )}

        {/* Book Search & Folder Filter (shown when expanded) */}
        {showAllBooks && (
          <div className="mb-3 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={bookSearchQuery}
                onChange={(e) => setBookSearchQuery(e.target.value)}
                placeholder="বইয়ের নাম দিয়ে খুঁজুন..."
                className="w-full pl-8 pr-8 py-2 text-xs rounded-xl bg-white border border-gray-200 text-gray-800 placeholder-gray-400 focus:outline-none focus:border-emerald-500"
              />
              {bookSearchQuery && (
                <button
                  type="button"
                  onClick={() => setBookSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                  aria-label="খোঁজা পরিষ্কার করুন"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {bookCategories.map((cat) => {
                const isActive = selectedBookCategory === cat;
                const count =
                  cat === 'সব'
                    ? allPdfBooks.length
                    : cat === 'ডাউনলোডকৃত'
                    ? Object.keys(downloadedMetaMap).length
                    : allPdfBooks.filter((b) => b.folderName === cat).length;

                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedBookCategory(cat)}
                    className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                      isActive
                        ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                        : 'bg-white text-gray-600 border-gray-200 hover:border-emerald-400 hover:text-emerald-800'
                    }`}
                  >
                    {cat} ({toBnDigits(count)})
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-3.5">
          {visibleFolderGroups.length === 0 ? (
            <div className="p-5 bg-white border border-gray-200 rounded-2xl text-center text-xs text-gray-500">
              {selectedBookCategory === 'ডাউনলোডকৃত'
                ? 'এখনও কোনো বই অ্যাপে ডাউনলোড করা হয়নি। যেকোনো বইয়ে ক্লিক করে ডাউনলোড করুন।'
                : 'আপনার খোঁজা অনুযায়ী কোনো বই পাওয়া যায়নি।'}
            </div>
          ) : (
            visibleFolderGroups.map((group) => {
              const totalFolderCount = allPdfBooks.filter((b) => b.folderName === group.folderName).length;
              const folderErrors = group.books
                .map((b) => ({ book: b, err: downloadErrorMap[b.id] }))
                .filter((x) => Boolean(x.err));

              return (
                <div
                  key={group.folderName}
                  className="rounded-2xl bg-white border border-emerald-200/90 p-3 shadow-xs space-y-2.5"
                >
                  {/* Folder Section Divider Header */}
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-emerald-100">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                        <FolderOpen className="w-3.5 h-3.5" />
                      </span>
                      <h3 className="text-xs font-bold text-emerald-950 truncate">
                        {group.folderName}
                      </h3>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                      {toBnDigits(showAllBooks ? group.books.length : totalFolderCount)}টি বই
                    </span>
                  </div>

                  {/* Strictly 4 Books Per Row Grid */}
                  <div className="grid grid-cols-4 gap-2">
                    {group.books.map((book) => {
                      const downloadedMeta = downloadedMetaMap[book.id];
                      const isDownloaded = Boolean(downloadedMeta);
                      const downloadProgress = downloadingMap[book.id];
                      const isDownloading = Boolean(downloadProgress);
                      const progress = pdfProgressMap[book.id] || getPdfReadingProgress(book.id, book.totalPages);
                      const total = downloadedMeta?.totalPages || progress.totalPages || book.totalPages;
                      const hasStarted = progress.updatedAt > 0 && progress.page > 1 && total > 1;

                      return (
                        <div
                          key={book.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleOpenOrDownloadBook(book)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleOpenOrDownloadBook(book);
                            }
                          }}
                          className="flex flex-col items-center cursor-pointer group select-none"
                          title={book.title}
                        >
                          {/* Compact 3:4 Book Cover Image */}
                          <div className="w-full aspect-[3/4] rounded-xl overflow-hidden shadow-xs relative border border-emerald-900/30 bg-emerald-950 group-hover:ring-2 group-hover:ring-emerald-500 transition-all">
                            <img
                              src={getBookCoverImage(book.coverTheme)}
                              alt={book.title}
                              referrerPolicy="no-referrer"
                              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/20" />
                            <div className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 opacity-90" />

                            {/* Top Status & Remove Action */}
                            <div className="relative z-10 flex items-start justify-between p-1">
                              {(isDownloaded || book.isCustomDriveBook) && !isDownloading ? (
                                <button
                                  type="button"
                                  onClick={(e) => handleRemoveOfflineOrCustomBook(e, book)}
                                  title={book.isCustomDriveBook ? 'বইটি তালিকা থেকে সরান' : 'অফলাইন ফাইল মুছুন'}
                                  className="w-4 h-4 rounded-full bg-black/55 hover:bg-red-600 text-white/90 flex items-center justify-center transition cursor-pointer"
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              ) : (
                                <span />
                              )}

                              {isDownloading ? (
                                <span className="w-4 h-4 rounded-full bg-teal-600/90 text-white flex items-center justify-center shadow-xs">
                                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                </span>
                              ) : isDownloaded ? (
                                <span
                                  className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-xs"
                                  title="অ্যাপে ডাউনলোডকৃত"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                </span>
                              ) : (
                                <span
                                  className="w-4 h-4 rounded-full bg-black/55 text-amber-200 flex items-center justify-center shadow-xs"
                                  title="ডাউনলোড করে পড়ুন"
                                >
                                  <Download className="w-2.5 h-2.5" />
                                </span>
                              )}
                            </div>

                            {/* Center Downloading Overlay */}
                            {isDownloading && (
                              <div className="absolute inset-0 z-10 bg-black/55 flex flex-col items-center justify-center px-1 text-center">
                                <Loader2 className="w-4 h-4 text-teal-300 animate-spin mb-0.5" />
                                <span className="text-[9px] font-bold text-white">
                                  {downloadProgress.pct > 0
                                    ? `${toBnDigits(downloadProgress.pct)}%`
                                    : formatBytesBn(downloadProgress.loadedBytes)}
                                </span>
                              </div>
                            )}

                            {/* Cover Bottom Title Plaque */}
                            <div className="absolute inset-x-0 bottom-0 z-10 p-1.5 pl-2">
                              <p className="text-[9px] font-bold leading-tight text-amber-50 line-clamp-2 drop-shadow-xs">
                                {book.title}
                              </p>
                              {hasStarted && !isDownloading && (
                                <p className="text-[8px] text-emerald-300 font-semibold mt-0.5">
                                  পৃঃ {toBnDigits(progress.page)}
                                </p>
                              )}
                            </div>

                            {/* Bottom Progress Strip if Downloading */}
                            {isDownloading && (
                              <div className="absolute inset-x-0 bottom-0 z-20 h-1 bg-black/40">
                                <div
                                  className="h-full bg-teal-400 transition-all duration-200"
                                  style={{ width: `${Math.max(10, downloadProgress.pct || 25)}%` }}
                                />
                              </div>
                            )}
                          </div>

                          {/* Book Title Only (No Extra Description) */}
                          <p className="mt-1 text-[10px] font-semibold text-gray-800 group-hover:text-emerald-800 leading-tight text-center line-clamp-2 w-full px-0.5">
                            {book.title}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Show download errors only if any book in this folder failed */}
                  {folderErrors.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {folderErrors.map(({ book, err }) => {
                        const externalUrl = getExternalBookViewUrl(book);
                        return (
                          <div
                            key={book.id}
                            className="text-[10.5px] text-red-700 font-medium bg-red-50 border border-red-200 rounded-xl px-2.5 py-2 space-y-1.5"
                          >
                            <div className="flex items-start gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                              <span className="leading-relaxed">
                                <strong>{book.title}:</strong> {err}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 pl-5">
                              <button
                                type="button"
                                onClick={() => handleOpenOrDownloadBook(book)}
                                className="px-2.5 py-1 rounded-md bg-white border border-red-200 text-red-700 hover:bg-red-100 text-[10px] font-bold transition cursor-pointer"
                              >
                                আবার চেষ্টা করুন
                              </button>
                              {externalUrl && (
                                <a
                                  href={externalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition"
                                >
                                  ব্রাউজারে খুলুন
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {/* Show All Books / Collapse Toggle Button */}
          {allPdfBooks.length > 4 && (
            <button
              type="button"
              onClick={() => {
                if (showAllBooks) {
                  setBookSearchQuery('');
                  setSelectedBookCategory('সব');
                }
                setShowAllBooks((prev) => !prev);
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              {showAllBooks ? (
                <>
                  <ChevronUp className="w-4 h-4 text-emerald-700" />
                  <span>সংক্ষিপ্ত করুন (উপরের ৪টি বই দেখুন)</span>
                </>
              ) : (
                <>
                  <span>সব বই দেখুন ({toBnDigits(allPdfBooks.length)}টি) · Show All Books</span>
                  <ChevronDown className="w-4 h-4 text-emerald-700" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Manual Notes */}
      <div>
        <h2 className="text-base font-bold text-gray-800 mb-2.5 flex items-center">
          <NotebookText className="w-4 h-4 mr-2 text-teal-600" />
          <span>আমার নোটস ({manualNotes.length})</span>
        </h2>
        <div className="grid grid-cols-1 gap-3">
          {manualNotes.length === 0 ? (
            <div className="p-3.5 bg-white border border-gray-200 rounded-xl text-center text-xs text-gray-500">
              এখনও কোনো নোট যোগ করা হয়নি। উপরের বক্সে লিখে সেভ করুন।
            </div>
          ) : (
            manualNotes.map(renderNoteCard)
          )}
        </div>
      </div>

      {/* Library Notes */}
      <div className="pt-1">
        <h2 className="text-base font-bold text-gray-800 mb-2.5 flex items-center">
          <BookOpen className="w-4 h-4 mr-2 text-blue-600" />
          <span>স্বয়ংক্রিয় লাইব্রেরি নোটস ({autoNotes.length})</span>
        </h2>
        <div className="grid grid-cols-1 gap-3">
          {autoNotes.map(renderNoteCard)}
        </div>
      </div>

      {/* Delete Confirmation Alert */}
      {noteToDelete && (
        <CustomAlertDialog
          title="নোট মুছে ফেলা"
          message={`আপনি কি নিশ্চিত যে আপনি এই নোটটি মুছে ফেলতে চান?`}
          isSuccess={false}
          isConfirm={true}
          onConfirm={() => {
            onDeleteNote(noteToDelete.id);
            setNoteToDelete(null);
          }}
          onDismiss={() => setNoteToDelete(null)}
        />
      )}

      {/* Top-Tabbed Interactive PDF Reader */}
      {activePdfSession && (
        <PdfBookReaderModal
          book={activePdfSession.book}
          initialMode={activePdfSession.mode}
          onClose={() => {
            setActivePdfSession(null);
            refreshDownloadedMeta();
          }}
          onProgressUpdate={handlePdfProgressUpdate}
          onOfflineSaved={refreshDownloadedMeta}
        />
      )}
    </div>
  );
};
