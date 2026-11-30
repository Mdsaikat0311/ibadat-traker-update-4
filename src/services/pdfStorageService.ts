import { PdfBook, toBnDigits } from '../data/pdfBooksData';

const PDF_IDB_NAME = 'ibadat_pdf_books_db';
const PDF_IDB_VERSION = 1;
const PDF_STORE_NAME = 'pdfs';
const CUSTOM_PDF_BOOKS_STORAGE_KEY = 'ibadat_custom_pdf_books_v1';

export interface DownloadedPdfRecord {
  bookId: string;
  data: ArrayBuffer;
  sizeBytes: number;
  downloadedAt: number;
  totalPages?: number;
}

export interface DownloadedPdfMeta {
  bookId: string;
  sizeBytes: number;
  downloadedAt: number;
  totalPages?: number;
}

/**
 * Extracts a Google Drive File ID from any standard Drive share/view/download link or raw ID.
 */
export function extractGoogleDriveFileId(input: string): string | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;

  // Match /file/d/<ID>/... or /d/<ID>/...
  const pathMatch = trimmed.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{15,})/);
  if (pathMatch?.[1]) return pathMatch[1];

  // Match ?id=<ID> or &id=<ID>
  try {
    const url = new URL(trimmed);
    const idParam = url.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{15,}$/.test(idParam)) {
      return idParam;
    }
  } catch {
    // Not a full URL; check if it's a raw Drive ID
  }

  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function isGoogleDriveLink(urlOrId: string): boolean {
  return Boolean(extractGoogleDriveFileId(urlOrId)) && (
    urlOrId.includes('drive.google.com') ||
    urlOrId.includes('drive.usercontent.google.com') ||
    /^[a-zA-Z0-9_-]{20,}$/.test(urlOrId.trim())
  );
}

export function getBookDownloadSourceUrl(book: PdfBook): string {
  const candidate = book.driveUrl || book.driveFileId || book.fileUrl || '';
  const driveId = extractGoogleDriveFileId(candidate);
  if (driveId) {
    return `/api/drive-download?id=${encodeURIComponent(driveId)}`;
  }
  if (/^https?:\/\//i.test(candidate)) {
    return `/api/drive-download?url=${encodeURIComponent(candidate)}`;
  }
  return candidate;
}

export function formatBytesBn(bytes: number): string {
  if (!bytes || bytes <= 0) return '০ KB';
  if (bytes < 1024 * 1024) {
    const kb = Math.max(1, Math.round(bytes / 1024));
    return `${toBnDigits(kb)} KB`;
  }
  const mb = (bytes / (1024 * 1024)).toFixed(1);
  return `${toBnDigits(mb)} MB`;
}

function openPdfDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(PDF_IDB_NAME, PDF_IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PDF_STORE_NAME)) {
        db.createObjectStore(PDF_STORE_NAME, { keyPath: 'bookId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open PDF IndexedDB'));
  });
}

export async function getDownloadedPdfData(bookId: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openPdfDb();
    return await new Promise<ArrayBuffer | null>((resolve) => {
      const tx = db.transaction(PDF_STORE_NAME, 'readonly');
      const store = tx.objectStore(PDF_STORE_NAME);
      const req = store.get(bookId);
      req.onsuccess = () => {
        const record = req.result as DownloadedPdfRecord | undefined;
        resolve(record?.data ?? null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function getAllDownloadedPdfMetaMap(): Promise<Record<string, DownloadedPdfMeta>> {
  try {
    const db = await openPdfDb();
    return await new Promise<Record<string, DownloadedPdfMeta>>((resolve) => {
      const tx = db.transaction(PDF_STORE_NAME, 'readonly');
      const store = tx.objectStore(PDF_STORE_NAME);
      const map: Record<string, DownloadedPdfMeta> = {};
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          const val = cursor.value as DownloadedPdfRecord;
          map[val.bookId] = {
            bookId: val.bookId,
            sizeBytes: val.sizeBytes,
            downloadedAt: val.downloadedAt,
            totalPages: val.totalPages
          };
          cursor.continue();
        } else {
          resolve(map);
        }
      };
      cursorReq.onerror = () => resolve(map);
    });
  } catch {
    return {};
  }
}

export async function saveDownloadedPdfData(
  bookId: string,
  data: ArrayBuffer,
  totalPages?: number
): Promise<DownloadedPdfMeta> {
  const db = await openPdfDb();
  const record: DownloadedPdfRecord = {
    bookId,
    data,
    sizeBytes: data.byteLength,
    downloadedAt: Date.now(),
    totalPages
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PDF_STORE_NAME, 'readwrite');
    const store = tx.objectStore(PDF_STORE_NAME);
    const req = store.put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Failed to store PDF'));
  });

  return {
    bookId: record.bookId,
    sizeBytes: record.sizeBytes,
    downloadedAt: record.downloadedAt,
    totalPages: record.totalPages
  };
}

export async function updateDownloadedPdfTotalPages(bookId: string, totalPages: number): Promise<void> {
  if (!totalPages || totalPages <= 0) return;
  try {
    const db = await openPdfDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PDF_STORE_NAME, 'readwrite');
      const store = tx.objectStore(PDF_STORE_NAME);
      const getReq = store.get(bookId);
      getReq.onsuccess = () => {
        const record = getReq.result as DownloadedPdfRecord | undefined;
        if (record && record.totalPages !== totalPages) {
          record.totalPages = totalPages;
          store.put(record);
        }
        resolve();
      };
      getReq.onerror = () => resolve();
    });
  } catch {
    // Ignore cleanly
  }
}

export async function deleteDownloadedPdfData(bookId: string): Promise<void> {
  try {
    const db = await openPdfDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PDF_STORE_NAME, 'readwrite');
      const store = tx.objectStore(PDF_STORE_NAME);
      const req = store.delete(bookId);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // Ignore cleanly
  }
}

/**
 * Checks if buffer begins with %PDF- (allowing small leading whitespace).
 */
function hasPdfSignature(buffer: ArrayBuffer): boolean {
  const view = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 1024));
  const header = new TextDecoder('ascii').decode(view);
  return header.includes('%PDF-');
}

export async function downloadBookPdfToApp(
  book: PdfBook,
  onProgress?: (pct: number, loadedBytes: number, totalBytes?: number) => void
): Promise<ArrayBuffer> {
  const sourceUrl = getBookDownloadSourceUrl(book);
  if (!sourceUrl) {
    throw new Error('বইটির ডাউনলোড লিংক পাওয়া যায়নি।');
  }

  const response = await fetch(sourceUrl);
  if (!response.ok) {
    let errMsg = 'বইটি ডাউনলোড করা যায়নি।';
    try {
      const json = await response.json();
      if (json?.error) errMsg = json.error;
    } catch {}
    throw new Error(errMsg);
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new Error(
      'গুগল ড্রাইভ থেকে সরাসরি PDF পাওয়া যায়নি। অনুগ্রহ করে নিশ্চিত করুন ড্রাইভ লিংকটি Public ("Anyone with the link") করা আছে।'
    );
  }

  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : undefined;

  let buffer: ArrayBuffer;

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loadedBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loadedBytes += value.byteLength;
        if (onProgress) {
          const pct = totalBytes && totalBytes > 0
            ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100))
            : 0;
          onProgress(pct, loadedBytes, totalBytes);
        }
      }
    }

    const merged = new Uint8Array(loadedBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    buffer = merged.buffer;
  } else {
    buffer = await response.arrayBuffer();
  }

  if (!buffer || buffer.byteLength < 64 || !hasPdfSignature(buffer)) {
    throw new Error(
      'ডাউনলোডকৃত ফাইলটি সঠিক PDF নয়। অনুগ্রহ করে গুগল ড্রাইভের Public PDF লিংক দিন।'
    );
  }

  await saveDownloadedPdfData(book.id, buffer, book.totalPages > 1 ? book.totalPages : undefined);
  onProgress?.(100, buffer.byteLength, buffer.byteLength);
  return buffer;
}

export function getCustomPdfBooks(): PdfBook[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PDF_BOOKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomPdfBooks(books: PdfBook[]): void {
  try {
    localStorage.setItem(CUSTOM_PDF_BOOKS_STORAGE_KEY, JSON.stringify(books));
  } catch {
    // Ignore storage quota errors
  }
}

export function addCustomDriveBook(input: {
  title: string;
  author?: string;
  subtitle?: string;
  driveLink: string;
  categoryLabel?: string;
}): PdfBook {
  const fileId = extractGoogleDriveFileId(input.driveLink);
  if (!fileId) {
    throw new Error('সঠিক গুগল ড্রাইভ পাবলিক লিংক দিন।');
  }

  const lowerTitle = input.title.toLowerCase();
  let coverTheme: PdfBook['coverTheme'] = 'hadith';
  if (/কুরআন|সালাত|নামাজ|দু.?আ|হিসনুল|সূরা|ফজর|রাত/.test(lowerTitle)) {
    coverTheme = 'dua';
  } else if (/তাওহীদ|ঈমান|আকীদা|ইলম/.test(lowerTitle)) {
    coverTheme = 'tawhid';
  } else if (/আবু বকর|আলী|আয়েশা|ইমাম|সাহাবা|জীবন/.test(lowerTitle)) {
    coverTheme = 'sahaba';
  } else if (/পর্দা|চরিত্র|আসক্তি/.test(lowerTitle)) {
    coverTheme = 'ethics';
  } else if (/যাত্রা|ঝরে|ঘুরে|বাতাস|স্বপ্ন/.test(lowerTitle)) {
    coverTheme = 'tazkiyah';
  }

  const newBook: PdfBook = {
    id: `gdrive_${fileId}_${Date.now().toString(36)}`,
    title: input.title.trim(),
    subtitle: (input.subtitle || 'গুগল ড্রাইভ থেকে যুক্ত করা ইসলামিক পিডিএফ বই').trim(),
    author: (input.author || 'সংগ্রহীত কিতাব').trim(),
    fileUrl: input.driveLink.trim(),
    driveUrl: input.driveLink.trim(),
    driveFileId: fileId,
    coverTheme,
    folderName: 'আমার যুক্ত বইসমূহ',
    totalPages: 1,
    categoryLabel: (input.categoryLabel || 'গুগল ড্রাইভ লাইব্রেরি').trim(),
    isCustomDriveBook: true,
    chapters: [
      { title: 'প্রচ্ছদ ও শুরু', page: 1, subtitle: 'বইয়ের শুরু' }
    ]
  };

  const existing = getCustomPdfBooks();
  saveCustomPdfBooks([newBook, ...existing]);
  return newBook;
}

export async function removeCustomPdfBook(bookId: string): Promise<PdfBook[]> {
  const existing = getCustomPdfBooks();
  const next = existing.filter((b) => b.id !== bookId);
  saveCustomPdfBooks(next);
  await deleteDownloadedPdfData(bookId);
  return next;
}
