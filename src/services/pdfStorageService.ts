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

// In-memory cache so PDFs still open immediately even if Android WebView IndexedDB rejects large files
const memoryPdfCache = new Map<string, DownloadedPdfRecord>();

/**
 * Extracts a Google Drive File ID from any standard Drive share/view/download link or raw ID.
 */
export function extractGoogleDriveFileId(input: string): string | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;

  // Reject Google Drive folder URLs explicitly
  if (/\/drive\/(?:u\/\d+\/)?folders\//i.test(trimmed)) {
    return null;
  }

  // Match /file/d/<ID>/..., /file/u/0/d/<ID>/..., or /d/<ID>/...
  const pathMatch = trimmed.match(/\/(?:file\/(?:u\/\d+\/)?|document\/(?:u\/\d+\/)?|presentation\/(?:u\/\d+\/)?)?d\/([a-zA-Z0-9_-]{15,})/);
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

export function extractGoogleDriveResourceKey(input: string): string | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    const rk = url.searchParams.get('resourcekey');
    if (rk && /^[a-zA-Z0-9_-]{5,}$/.test(rk)) {
      return rk;
    }
  } catch {}
  return null;
}

export function isGoogleDriveFolderLink(input: string): boolean {
  return /\/drive\/(?:u\/\d+\/)?folders\//i.test((input || '').trim());
}

export function getGoogleDocsExportPdfUrl(input: string): string | null {
  const trimmed = (input || '').trim();
  const docMatch = trimmed.match(/docs\.google\.com\/(document|presentation|spreadsheets)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{15,})/i);
  if (!docMatch) return null;
  const kind = docMatch[1].toLowerCase();
  const id = docMatch[2];
  if (kind === 'presentation') {
    return `https://docs.google.com/presentation/d/${encodeURIComponent(id)}/export/pdf`;
  }
  return `https://docs.google.com/${kind}/d/${encodeURIComponent(id)}/export?format=pdf`;
}

export function getExternalBookViewUrl(book: PdfBook): string | null {
  const candidate = (book.driveUrl || book.fileUrl || '').trim();
  if (/^https?:\/\//i.test(candidate)) return candidate;
  if (book.driveFileId) {
    return `https://drive.google.com/file/d/${encodeURIComponent(book.driveFileId)}/view?usp=sharing`;
  }
  return null;
}

export function getInAppPreviewUrl(book: PdfBook): string | null {
  const candidate = (book.driveUrl || book.driveFileId || book.fileUrl || '').trim();
  if (!candidate || isGoogleDriveFolderLink(candidate)) return null;

  const docMatch = candidate.match(/docs\.google\.com\/(document|presentation|spreadsheets)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{15,})/i);
  if (docMatch) {
    const kind = docMatch[1].toLowerCase();
    const id = docMatch[2];
    return `https://docs.google.com/${kind}/d/${encodeURIComponent(id)}/preview`;
  }

  const driveId = extractGoogleDriveFileId(candidate);
  const resourceKey = extractGoogleDriveResourceKey(candidate);
  if (driveId) {
    const u = new URL(`https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview`);
    if (resourceKey) u.searchParams.set('resourcekey', resourceKey);
    return u.toString();
  }

  if (/^https?:\/\//i.test(candidate)) {
    return `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(candidate)}`;
  }
  return null;
}

export function getDirectNavigatorDownloadUrl(book: PdfBook): string | null {
  const candidate = (book.driveUrl || book.driveFileId || book.fileUrl || '').trim();
  if (!candidate || isGoogleDriveFolderLink(candidate)) return null;

  const docsExportUrl = getGoogleDocsExportPdfUrl(candidate);
  if (docsExportUrl) return docsExportUrl;

  const driveId = extractGoogleDriveFileId(candidate);
  const resourceKey = extractGoogleDriveResourceKey(candidate);
  if (driveId) {
    return buildDriveDirectDownloadUrl(driveId, resourceKey, true);
  }

  if (/^https?:\/\//i.test(candidate)) {
    return candidate;
  }
  return null;
}

export function isGoogleDriveLink(urlOrId: string): boolean {
  return Boolean(extractGoogleDriveFileId(urlOrId)) && (
    urlOrId.includes('drive.google.com') ||
    urlOrId.includes('drive.usercontent.google.com') ||
    urlOrId.includes('docs.google.com') ||
    /^[a-zA-Z0-9_-]{20,}$/.test(urlOrId.trim())
  );
}

export function isCordovaOrLocalFileRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const { protocol, hostname, port } = window.location;
  return (
    Boolean((window as any).cordova) ||
    protocol === 'file:' ||
    protocol === 'capacitor:' ||
    (hostname === 'localhost' && !port)
  );
}

function buildDriveDirectDownloadUrl(
  driveId: string,
  resourceKey: string | null,
  withConfirmParam: boolean
): string {
  const u = new URL('https://drive.usercontent.google.com/download');
  u.searchParams.set('id', driveId);
  u.searchParams.set('export', 'download');
  if (withConfirmParam) {
    u.searchParams.set('confirm', 't');
  }
  if (resourceKey) {
    u.searchParams.set('resourcekey', resourceKey);
  }
  return u.toString();
}

export function getBookDownloadSourceUrl(book: PdfBook): string {
  const candidate = book.driveUrl || book.driveFileId || book.fileUrl || '';
  const docsExportUrl = getGoogleDocsExportPdfUrl(candidate);
  if (docsExportUrl) {
    return isCordovaOrLocalFileRuntime()
      ? docsExportUrl
      : `/api/drive-download?url=${encodeURIComponent(docsExportUrl)}`;
  }

  const driveId = extractGoogleDriveFileId(candidate);
  const resourceKey = extractGoogleDriveResourceKey(candidate);
  if (driveId) {
    if (isCordovaOrLocalFileRuntime()) {
      return buildDriveDirectDownloadUrl(driveId, resourceKey, true);
    }
    const base = `/api/drive-download?id=${encodeURIComponent(driveId)}`;
    return resourceKey ? `${base}&resourcekey=${encodeURIComponent(resourceKey)}` : base;
  }
  if (/^https?:\/\//i.test(candidate)) {
    if (isCordovaOrLocalFileRuntime()) {
      return candidate;
    }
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
  const cached = memoryPdfCache.get(bookId);
  if (cached?.data && cached.data.byteLength > 0) {
    return cached.data;
  }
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
  const map: Record<string, DownloadedPdfMeta> = {};
  memoryPdfCache.forEach((val, key) => {
    map[key] = {
      bookId: val.bookId,
      sizeBytes: val.sizeBytes,
      downloadedAt: val.downloadedAt,
      totalPages: val.totalPages
    };
  });

  try {
    const db = await openPdfDb();
    return await new Promise<Record<string, DownloadedPdfMeta>>((resolve) => {
      const tx = db.transaction(PDF_STORE_NAME, 'readonly');
      const store = tx.objectStore(PDF_STORE_NAME);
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
    return map;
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
  memoryPdfCache.delete(bookId);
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
 * Checks if buffer begins with %PDF- (allowing small leading whitespace/BOM).
 */
function hasPdfSignature(buffer: ArrayBuffer): boolean {
  const view = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 1024));
  const header = new TextDecoder('ascii').decode(view);
  return header.includes('%PDF-');
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function isLikelyHtmlBuffer(buffer: ArrayBuffer): boolean {
  const sample = new TextDecoder('utf-8', { fatal: false })
    .decode(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 1024)))
    .trimStart()
    .toLowerCase();
  return (
    sample.startsWith('<!doctype') ||
    sample.startsWith('<html') ||
    sample.startsWith('<head') ||
    sample.startsWith('<body') ||
    sample.includes('<form')
  );
}

function isDriveAuthOrPrivateHtml(html: string): boolean {
  return /accounts\.google\.com\/ServiceLogin|Sign in - Google|Request access|You need access/i.test(
    html
  );
}

function buildDriveConfirmUrl(
  html: string,
  driveId: string,
  resourceKey?: string | null
): string | null {
  const formMatch = html.match(/<form\b[^>]*\baction=(["'])([^"']+)\1[^>]*>([\s\S]*?)<\/form>/i);
  const actionRaw =
    formMatch?.[2] || html.match(/\baction=(["'])([^"']+)\1/i)?.[2] || '';
  const formBody = formMatch?.[3] || html;

  const params = new URLSearchParams();
  const inputRegex = /<input\b([^>]+)>/gi;
  let inputMatch: RegExpExecArray | null;
  while ((inputMatch = inputRegex.exec(formBody)) !== null) {
    const attrs = inputMatch[1];
    const nameMatch = attrs.match(/\bname=(["'])([^"']+)\1/i);
    const valueMatch = attrs.match(/\bvalue=(["'])([^"']*)\1/i);
    if (nameMatch?.[2] && valueMatch) {
      params.set(decodeHtmlEntities(nameMatch[2]), decodeHtmlEntities(valueMatch[2]));
    }
  }

  if (!params.has('confirm') && !params.has('uuid')) {
    const hrefMatch =
      html.match(/<a\b[^>]*\bid=(["'])uc-download-link\1[^>]*\bhref=(["'])([^"']+)\2/i)?.[3] ||
      html.match(/<a\b[^>]*\bhref=(["'])([^"']*export=download[^"']*)\1/i)?.[2];
    if (hrefMatch) {
      try {
        const u = new URL(decodeHtmlEntities(hrefMatch), 'https://drive.usercontent.google.com');
        if (resourceKey && !u.searchParams.has('resourcekey')) {
          u.searchParams.set('resourcekey', resourceKey);
        }
        return u.toString();
      } catch {}
    }

    const confirmInline = html.match(/confirm=([0-9A-Za-z_+-]+)/i);
    const uuidInline = html.match(/uuid=([0-9A-Za-z_+-]+)/i);
    if (!confirmInline && !uuidInline) return null;
    if (confirmInline?.[1]) params.set('confirm', confirmInline[1]);
    if (uuidInline?.[1]) params.set('uuid', uuidInline[1]);
  }

  const decodedAction = decodeHtmlEntities(actionRaw);
  const baseAction = decodedAction.startsWith('http')
    ? decodedAction
    : 'https://drive.usercontent.google.com/download';
  const confirmUrl = new URL(baseAction);
  params.forEach((v, k) => confirmUrl.searchParams.set(k, v));
  if (!confirmUrl.searchParams.has('id')) confirmUrl.searchParams.set('id', driveId);
  if (!confirmUrl.searchParams.has('export')) confirmUrl.searchParams.set('export', 'download');
  if (!confirmUrl.searchParams.has('confirm')) confirmUrl.searchParams.set('confirm', 't');
  if (resourceKey && !confirmUrl.searchParams.has('resourcekey')) {
    confirmUrl.searchParams.set('resourcekey', resourceKey);
  }
  return confirmUrl.toString();
}

async function readFetchResponseBuffer(
  response: Response,
  onProgress?: (pct: number, loadedBytes: number, totalBytes?: number) => void
): Promise<ArrayBuffer> {
  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : undefined;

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
          const pct =
            totalBytes && totalBytes > 0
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
    return merged.buffer;
  }

  return response.arrayBuffer();
}

function xhrDownloadArrayBuffer(
  url: string,
  onProgress?: (pct: number, loadedBytes: number, totalBytes?: number) => void
): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'arraybuffer';
    xhr.withCredentials = false;

    xhr.onprogress = (event) => {
      if (onProgress) {
        const total = event.lengthComputable && event.total > 0 ? event.total : undefined;
        const pct = total ? Math.min(99, Math.round((event.loaded / total) * 100)) : 0;
        onProgress(pct, event.loaded, total);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response instanceof ArrayBuffer) {
        resolve(xhr.response);
      } else {
        reject(new Error(`HTTP ${xhr.status || 0}`));
      }
    };

    xhr.onerror = () => reject(new Error('Network request failed (XHR)'));
    xhr.ontimeout = () => reject(new Error('Network request timed out (XHR)'));
    xhr.send();
  });
}

function hasCordovaNativeHttp(): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).cordova?.plugin?.http?.sendRequest);
}

function cordovaNativeHttpGetArrayBuffer(url: string): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const httpPlugin = (window as any).cordova?.plugin?.http;
    if (!httpPlugin?.sendRequest) {
      reject(new Error('Cordova HTTP plugin unavailable'));
      return;
    }
    httpPlugin.sendRequest(
      url,
      {
        method: 'get',
        responseType: 'arraybuffer',
        timeout: 60,
        followRedirect: true,
        headers: {
          Accept: 'application/pdf,application/octet-stream,*/*'
        }
      },
      (response: any) => {
        if (response?.data instanceof ArrayBuffer) {
          resolve(response.data);
        } else if (response?.data?.buffer instanceof ArrayBuffer) {
          resolve(response.data.buffer);
        } else if (typeof response?.data === 'string') {
          resolve(new TextEncoder().encode(response.data).buffer);
        } else {
          reject(new Error('Invalid native HTTP response'));
        }
      },
      (err: any) => {
        reject(new Error(`HTTP ${err?.status || 0}: ${err?.error || 'Native HTTP failed'}`));
      }
    );
  });
}

function formatHttpStatusError(status: number, fallbackText?: string): Error {
  if (fallbackText) return new Error(fallbackText);
  if (status === 401 || status === 403) {
    return new Error(
      'গুগল ড্রাইভ থেকে অ্যাক্সেস পাওয়া যায়নি (HTTP 403)। অনুগ্রহ করে ফাইলটি Public ("Anyone with the link") করুন।'
    );
  }
  if (status === 404) {
    return new Error('গুগল ড্রাইভে ফাইলটি পাওয়া যায়নি (HTTP 404)। লিংকটি সঠিক কিনা যাচাই করুন।');
  }
  return new Error(`ডাউনলোড সার্ভার থেকে ত্রুটি এসেছে (HTTP ${status})।`);
}

async function validateOrFollowDriveHtmlBuffer(
  buffer: ArrayBuffer,
  sourceUrl: string,
  driveId: string | null,
  resourceKey: string | null,
  onProgress?: (pct: number, loadedBytes: number, totalBytes?: number) => void,
  depth = 0
): Promise<ArrayBuffer> {
  if (buffer && buffer.byteLength >= 64 && hasPdfSignature(buffer)) {
    return buffer;
  }

  if (buffer && buffer.byteLength > 0 && isLikelyHtmlBuffer(buffer)) {
    const html = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
    if (driveId && depth < 2) {
      const confirmedUrl = buildDriveConfirmUrl(html, driveId, resourceKey);
      if (confirmedUrl && confirmedUrl !== sourceUrl) {
        return fetchPdfBufferFromUrl(confirmedUrl, driveId, resourceKey, onProgress, depth + 1);
      }
    }
    if (isDriveAuthOrPrivateHtml(html)) {
      throw new Error(
        'ড্রাইভ ফাইলটি Public নয়। অনুগ্রহ করে Google Drive-এ "Anyone with the link" (Viewer) করে আবার চেষ্টা করুন।'
      );
    }
    throw new Error(
      'গুগল ড্রাইভ থেকে সরাসরি PDF পাওয়া যায়নি। ফাইলটি Public ("Anyone with the link") এবং সঠিক PDF কিনা যাচাই করুন।'
    );
  }

  throw new Error('ডাউনলোডকৃত ফাইলটি সঠিক PDF নয়।');
}

async function fetchPdfBufferFromUrl(
  url: string,
  driveId: string | null,
  resourceKey: string | null,
  onProgress?: (pct: number, loadedBytes: number, totalBytes?: number) => void,
  depth = 0
): Promise<ArrayBuffer> {
  const isExternal = /^https?:\/\//i.test(url);

  // 1. Try native Cordova HTTP plugin first if installed on device (bypasses all WebView CORS quirks)
  if (isExternal && hasCordovaNativeHttp()) {
    try {
      const nativeBuf = await cordovaNativeHttpGetArrayBuffer(url);
      return await validateOrFollowDriveHtmlBuffer(
        nativeBuf,
        url,
        driveId,
        resourceKey,
        onProgress,
        depth
      );
    } catch (nativeErr: any) {
      const nMsg = String(nativeErr?.message || '');
      if (/Public|সঠিক PDF|সরাসরি PDF পাওয়া যায়নি|HTTP 404/i.test(nMsg)) {
        throw nativeErr;
      }
      // Fall through to standard WebView fetch / XHR
    }
  }

  // 2. Standard fetch with stream reader + arrayBuffer/XHR fallback
  try {
    const response = await fetch(url, {
      method: 'GET',
      credentials: isExternal ? 'omit' : 'same-origin',
      redirect: 'follow'
    });

    if (!response.ok) {
      let jsonError: string | undefined;
      try {
        const json = await response.json();
        if (json?.error) jsonError = json.error;
      } catch {}
      throw formatHttpStatusError(response.status, jsonError);
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      const html = await response.text();
      if (driveId && depth < 2) {
        const confirmedUrl = buildDriveConfirmUrl(html, driveId, resourceKey);
        if (confirmedUrl && confirmedUrl !== url) {
          return fetchPdfBufferFromUrl(confirmedUrl, driveId, resourceKey, onProgress, depth + 1);
        }
      }
      if (isDriveAuthOrPrivateHtml(html)) {
        throw new Error(
          'ড্রাইভ ফাইলটি Public নয়। অনুগ্রহ করে Google Drive-এ "Anyone with the link" (Viewer) করে আবার চেষ্টা করুন।'
        );
      }
      throw new Error(
        'গুগল ড্রাইভ থেকে সরাসরি PDF পাওয়া যায়নি। ফাইলটি Public ("Anyone with the link") করা আছে কিনা যাচাই করুন।'
      );
    }

    const buffer = await readFetchResponseBuffer(response, onProgress);
    return await validateOrFollowDriveHtmlBuffer(
      buffer,
      url,
      driveId,
      resourceKey,
      onProgress,
      depth
    );
  } catch (fetchErr: any) {
    // Do not retry XHR if server explicitly responded with a formatted Bengali validation/HTTP error
    const msg = String(fetchErr?.message || '');
    const isExplicitAppError = /Public|সঠিক PDF|সরাসরি PDF পাওয়া যায়নি|HTTP 403|HTTP 404/i.test(msg);

    if (isExternal && !isExplicitAppError && typeof XMLHttpRequest !== 'undefined') {
      try {
        const xhrBuf = await xhrDownloadArrayBuffer(url, onProgress);
        return await validateOrFollowDriveHtmlBuffer(
          xhrBuf,
          url,
          driveId,
          resourceKey,
          onProgress,
          depth
        );
      } catch (xhrErr: any) {
        const xhrMsg = String(xhrErr?.message || '');
        if (/Public|সঠিক PDF|সরাসরি PDF পাওয়া যায়নি|HTTP 40[134]/i.test(xhrMsg)) {
          throw xhrErr;
        }
      }
    }
    throw fetchErr;
  }
}

export async function downloadBookPdfToApp(
  book: PdfBook,
  onProgress?: (pct: number, loadedBytes: number, totalBytes?: number) => void
): Promise<ArrayBuffer> {
  const candidate = book.driveUrl || book.driveFileId || book.fileUrl || '';
  const docsExportUrl = getGoogleDocsExportPdfUrl(candidate);
  const driveId = extractGoogleDriveFileId(candidate);
  const resourceKey = extractGoogleDriveResourceKey(candidate);
  const inCordovaOrFile = isCordovaOrLocalFileRuntime();

  if (isGoogleDriveFolderLink(candidate)) {
    throw new Error(
      'এটি গুগল ড্রাইভ ফোল্ডারের লিংক। অনুগ্রহ করে ফোল্ডারের ভেতরের নির্দিষ্ট PDF ফাইলের Public লিংক দিন।'
    );
  }

  const candidateUrls: string[] = [];

  if (docsExportUrl) {
    if (!inCordovaOrFile) {
      candidateUrls.push(`/api/drive-download?url=${encodeURIComponent(docsExportUrl)}`);
    }
    candidateUrls.push(docsExportUrl);
  } else if (driveId) {
    if (!inCordovaOrFile) {
      const apiBase = `/api/drive-download?id=${encodeURIComponent(driveId)}`;
      candidateUrls.push(resourceKey ? `${apiBase}&resourcekey=${encodeURIComponent(resourceKey)}` : apiBase);
    }
    candidateUrls.push(buildDriveDirectDownloadUrl(driveId, resourceKey, true));
    candidateUrls.push(buildDriveDirectDownloadUrl(driveId, resourceKey, false));
    // drive.google.com/uc always returns 403 CORS in WebView; only use when native Cordova HTTP is available
    if (hasCordovaNativeHttp()) {
      candidateUrls.push(
        `https://drive.google.com/uc?export=download&confirm=t&id=${encodeURIComponent(driveId)}${
          resourceKey ? `&resourcekey=${encodeURIComponent(resourceKey)}` : ''
        }`
      );
    }
  } else if (/^https?:\/\//i.test(candidate)) {
    if (!inCordovaOrFile) {
      candidateUrls.push(`/api/drive-download?url=${encodeURIComponent(candidate)}`);
    }
    candidateUrls.push(candidate);
  } else if (candidate) {
    candidateUrls.push(candidate);
  }

  if (candidateUrls.length === 0) {
    throw new Error('বইটির ডাউনলোড লিংক পাওয়া যায়নি।');
  }

  let buffer: ArrayBuffer | null = null;
  let bestError: Error | null = null;

  for (const url of candidateUrls) {
    try {
      buffer = await fetchPdfBufferFromUrl(url, driveId, resourceKey, onProgress);
      if (buffer) break;
    } catch (err: any) {
      const candidateErr = err instanceof Error ? err : new Error(String(err || ''));
      const currentMsg = bestError?.message || '';
      const nextMsg = candidateErr.message || '';
      const isNextGeneric = !nextMsg || /failed to fetch|network|HTTP\s+0/i.test(nextMsg);
      const isCurrentGeneric = !currentMsg || /failed to fetch|network|HTTP\s+0/i.test(currentMsg);
      if (!bestError || (isCurrentGeneric && !isNextGeneric) || !isNextGeneric) {
        bestError = candidateErr;
      }
    }
  }

  if (!buffer) {
    const rawMsg = String(bestError?.message || '');
    if (
      rawMsg &&
      !/failed to fetch|network request|load failed/i.test(rawMsg) &&
      !/^HTTP\s+0$/i.test(rawMsg)
    ) {
      throw new Error(rawMsg);
    }
    throw new Error(
      'বইটি ডাউনলোড করা যায়নি। আপনার ইন্টারনেট সংযোগ চালু আছে কিনা এবং ড্রাইভ ফাইলটি Public ("Anyone with the link") করা আছে কিনা যাচাই করুন অথবা নিচের "ব্রাউজারে খুলুন" ব্যবহার করুন।'
    );
  }

  const metaRecord: DownloadedPdfRecord = {
    bookId: book.id,
    data: buffer,
    sizeBytes: buffer.byteLength,
    downloadedAt: Date.now(),
    totalPages: book.totalPages > 1 ? book.totalPages : undefined
  };
  memoryPdfCache.set(book.id, metaRecord);

  try {
    await saveDownloadedPdfData(book.id, buffer, book.totalPages > 1 ? book.totalPages : undefined);
  } catch (storageErr) {
    // If Android WebView IndexedDB hits quota on huge PDFs, keep in memory and still open reader!
    console.warn('IndexedDB PDF save skipped; serving from memory cache:', storageErr);
  }

  onProgress?.(100, buffer.byteLength, buffer.byteLength);
  return buffer;
}

export async function importLocalPdfFileForBook(book: PdfBook, file: File): Promise<ArrayBuffer> {
  const buffer = await file.arrayBuffer();
  if (!buffer || buffer.byteLength < 64 || !hasPdfSignature(buffer)) {
    throw new Error('নির্বাচিত ফাইলটি সঠিক PDF নয়। অনুগ্রহ করে একটি বৈধ .pdf ফাইল নির্বাচন করুন।');
  }

  const metaRecord: DownloadedPdfRecord = {
    bookId: book.id,
    data: buffer,
    sizeBytes: buffer.byteLength,
    downloadedAt: Date.now(),
    totalPages: book.totalPages > 1 ? book.totalPages : undefined
  };
  memoryPdfCache.set(book.id, metaRecord);

  try {
    await saveDownloadedPdfData(book.id, buffer, book.totalPages > 1 ? book.totalPages : undefined);
  } catch (storageErr) {
    console.warn('IndexedDB local import save skipped; serving from memory cache:', storageErr);
  }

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
  if (isGoogleDriveFolderLink(input.driveLink)) {
    throw new Error(
      'এটি গুগল ড্রাইভ ফোল্ডারের লিংক। অনুগ্রহ করে নির্দিষ্ট একটি PDF ফাইলের Public লিংক দিন।'
    );
  }
  const fileId = extractGoogleDriveFileId(input.driveLink);
  if (!fileId) {
    throw new Error('সঠিক গুগল ড্রাইভ পাবলিক ফাইলের লিংক দিন।');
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
