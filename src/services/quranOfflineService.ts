import type { Ayah } from '../data/quranData';

const DB_NAME = 'ibadat_quran_offline_db';
const DB_VERSION = 1;
const STORE_SURAHS = 'surahs';
const STORE_AUDIO = 'audio';
const STORE_META = 'audio_surah_meta';

export const PREBUNDLED_SURAH_NUMBERS = [1, 103, 108, 109, 110, 111, 112, 113, 114];

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_SURAHS)) {
        db.createObjectStore(STORE_SURAHS, { keyPath: 'surahNumber' });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        const audioStore = db.createObjectStore(STORE_AUDIO, { keyPath: 'audioKey' });
        audioStore.createIndex('surahNumber', 'surahNumber', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'surahNumber' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
}

export async function getOfflineSurahAyahs(surahNumber: number): Promise<Ayah[] | null> {
  try {
    const db = await openDB();
    return await new Promise<Ayah[] | null>((resolve) => {
      const tx = db.transaction(STORE_SURAHS, 'readonly');
      const store = tx.objectStore(STORE_SURAHS);
      const req = store.get(surahNumber);
      req.onsuccess = () => {
        const res = req.result;
        if (res && Array.isArray(res.ayahs) && res.ayahs.length > 0) {
          resolve(res.ayahs as Ayah[]);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function saveOfflineSurahAyahs(surahNumber: number, ayahs: Ayah[]): Promise<void> {
  if (!ayahs || ayahs.length === 0) return;
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SURAHS, 'readwrite');
      const store = tx.objectStore(STORE_SURAHS);
      store.put({
        surahNumber,
        ayahs,
        downloadedAt: Date.now()
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('Failed saving offline Surah to IndexedDB:', err);
  }
}

export async function getDownloadedSurahNumbers(): Promise<number[]> {
  const set = new Set<number>(PREBUNDLED_SURAH_NUMBERS);

  // Check legacy localStorage entries
  if (typeof window !== 'undefined' && window.localStorage) {
    for (let s = 1; s <= 114; s++) {
      if (set.has(s)) continue;
      try {
        if (localStorage.getItem(`ibadat_quran_surah_v5_${s}`)) {
          set.add(s);
        }
      } catch {}
    }
  }

  // Check IndexedDB
  try {
    const db = await openDB();
    const keys = await new Promise<number[]>((resolve) => {
      const tx = db.transaction(STORE_SURAHS, 'readonly');
      const store = tx.objectStore(STORE_SURAHS);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const res = (req.result || []).map((k) => Number(k)).filter((n) => !isNaN(n));
        resolve(res);
      };
      req.onerror = () => resolve([]);
    });
    keys.forEach((k) => set.add(k));
  } catch {}

  return Array.from(set).sort((a, b) => a - b);
}

const memoryAudioCache = new Map<string, { data: ArrayBuffer; mimeType: string }>();

function hasCordovaNativeHttp(): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).cordova?.plugin?.http?.sendRequest);
}

function isLikelyTextOrErrorBuffer(buffer: ArrayBuffer): boolean {
  if (!buffer || buffer.byteLength < 512) return true;
  const sample = new TextDecoder('utf-8', { fatal: false })
    .decode(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 256)))
    .trimStart()
    .toLowerCase();
  return (
    sample.startsWith('<!doctype') ||
    sample.startsWith('<html') ||
    sample.startsWith('<head') ||
    sample.startsWith('<body') ||
    sample.startsWith('<?xml') ||
    sample.startsWith('{')
  );
}

function cordovaNativeHttpGetAudioBuffer(url: string): Promise<ArrayBuffer> {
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
        timeout: 25,
        followRedirect: true,
        headers: {
          Accept: 'audio/mpeg,audio/*,*/*'
        }
      },
      (response: any) => {
        if (response?.status && (response.status < 200 || response.status >= 300)) {
          reject(new Error(`HTTP ${response.status}`));
          return;
        }
        let buf: ArrayBuffer | null = null;
        if (response?.data instanceof ArrayBuffer) {
          buf = response.data;
        } else if (response?.data?.buffer) {
          const view = response.data as ArrayBufferView;
          buf = new Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice().buffer;
        }
        if (buf && !isLikelyTextOrErrorBuffer(buf)) {
          resolve(buf);
        } else {
          reject(new Error('Invalid native HTTP audio payload'));
        }
      },
      (err: any) => {
        reject(new Error(`HTTP ${err?.status || 0}: ${err?.error || 'Native HTTP failed'}`));
      }
    );
  });
}

function xhrGetAudioBuffer(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'arraybuffer';
    xhr.withCredentials = false;
    xhr.timeout = 25000;

    const onAbort = () => {
      try {
        xhr.abort();
      } catch {}
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    xhr.onload = () => {
      signal?.removeEventListener('abort', onAbort);
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response instanceof ArrayBuffer) {
        if (!isLikelyTextOrErrorBuffer(xhr.response)) {
          resolve(xhr.response);
        } else {
          reject(new Error('Invalid XHR audio payload'));
        }
      } else {
        reject(new Error(`HTTP ${xhr.status || 0}`));
      }
    };

    xhr.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('XHR network error'));
    };

    xhr.ontimeout = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('XHR timeout'));
    };

    xhr.send();
  });
}

export function buildAyahAudioCandidateUrls(surahNumber: number, ayah: Ayah): string[] {
  const paddedSurah = String(surahNumber).padStart(3, '0');
  const paddedAyah = String(ayah.numberInSurah).padStart(3, '0');
  const verseCode = `${paddedSurah}${paddedAyah}`;

  const candidates = [
    `https://verses.quran.com/Alafasy/mp3/${verseCode}.mp3`,
    `https://everyayah.com/data/Alafasy_128kbps/${verseCode}.mp3`,
    ayah.audioUrl || '',
    ayah.numberInQuran
      ? `https://cdn.islamic.network/quran/audio/128/ar.alafasy/${ayah.numberInQuran}.mp3`
      : ''
  ];

  const seen = new Set<string>();
  return candidates.filter((u) => {
    const trimmed = u.trim();
    if (!trimmed || seen.has(trimmed)) return false;
    seen.add(trimmed);
    return true;
  });
}

async function downloadSingleAudioBuffer(
  surahNumber: number,
  ayah: Ayah,
  signal?: AbortSignal
): Promise<ArrayBuffer> {
  const urls = buildAyahAudioCandidateUrls(surahNumber, ayah);
  if (urls.length === 0) {
    throw new Error('No audio URL available');
  }

  let lastError: unknown = new Error('Audio download failed');
  const useNativeHttp = hasCordovaNativeHttp();

  // Up to 2 passes across mirrors for mobile network resilience
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    for (const url of urls) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      // 1. Native Cordova HTTP plugin (bypasses WebView CORS on all CDNs)
      if (useNativeHttp) {
        try {
          return await cordovaNativeHttpGetAudioBuffer(url);
        } catch (err) {
          lastError = err;
        }
      }

      // 2. Standard fetch (works cleanly with verses.quran.com & everyayah.com CORS *)
      try {
        const resp = await fetch(url, {
          signal,
          mode: 'cors',
          credentials: 'omit'
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const buf = await resp.arrayBuffer();
        if (isLikelyTextOrErrorBuffer(buf)) {
          throw new Error('Invalid audio payload');
        }
        return buf;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') throw err;
        lastError = err;
      }

      // 3. XHR fallback for older Android WebViews
      try {
        return await xhrGetAudioBuffer(url, signal);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') throw err;
        lastError = err;
      }
    }

    if (attempt === 0 && !signal?.aborted) {
      await new Promise((r) => setTimeout(r, 350));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Audio download failed');
}

async function readOfflineAudioRecord(
  surahNumber: number,
  ayahNumber: number
): Promise<{ blob: Blob; buffer?: ArrayBuffer } | null> {
  const audioKey = `${surahNumber}_${ayahNumber}`;
  const mem = memoryAudioCache.get(audioKey);
  if (mem && mem.data.byteLength > 0) {
    return {
      blob: new Blob([mem.data], { type: mem.mimeType || 'audio/mpeg' }),
      buffer: mem.data
    };
  }

  try {
    const db = await openDB();
    return await new Promise<{ blob: Blob; buffer?: ArrayBuffer } | null>((resolve) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const store = tx.objectStore(STORE_AUDIO);
      const req = store.get(audioKey);
      req.onsuccess = () => {
        const res = req.result;
        if (!res) {
          resolve(null);
          return;
        }
        if (res.data instanceof ArrayBuffer && res.data.byteLength > 0) {
          resolve({
            blob: new Blob([res.data], { type: res.mimeType || 'audio/mpeg' }),
            buffer: res.data
          });
        } else if (res.blob instanceof Blob && res.blob.size > 0) {
          resolve({ blob: res.blob });
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function getOfflineAudioUrl(surahNumber: number, ayahNumber: number): Promise<string | null> {
  try {
    const record = await readOfflineAudioRecord(surahNumber, ayahNumber);
    if (record?.blob) {
      return URL.createObjectURL(record.blob);
    }
    return null;
  } catch {
    return null;
  }
}

export async function getOfflineAudioDataUrl(surahNumber: number, ayahNumber: number): Promise<string | null> {
  try {
    const record = await readOfflineAudioRecord(surahNumber, ayahNumber);
    if (!record?.blob) return null;
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        resolve(typeof reader.result === 'string' ? reader.result : null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(record.blob);
    });
  } catch {
    return null;
  }
}

export async function saveOfflineAyahAudio(
  surahNumber: number,
  ayahNumber: number,
  payload: ArrayBuffer | Blob,
  mimeType = 'audio/mpeg'
): Promise<void> {
  const audioKey = `${surahNumber}_${ayahNumber}`;
  const data = payload instanceof ArrayBuffer ? payload : await payload.arrayBuffer();
  if (!data || data.byteLength < 512) {
    throw new Error('Empty or invalid audio data');
  }

  memoryAudioCache.set(audioKey, { data, mimeType });

  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_AUDIO, 'readwrite');
    const store = tx.objectStore(STORE_AUDIO);
    store.put({
      audioKey,
      surahNumber,
      ayahNumber,
      data,
      mimeType,
      sizeBytes: data.byteLength,
      downloadedAt: Date.now()
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export async function markSurahAudioDownloaded(surahNumber: number, totalAyahs: number): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      const store = tx.objectStore(STORE_META);
      store.put({
        surahNumber,
        totalAyahs,
        downloadedAt: Date.now()
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

export async function getDownloadedAudioSurahNumbers(): Promise<number[]> {
  try {
    const db = await openDB();
    return await new Promise<number[]>((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const store = tx.objectStore(STORE_META);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        resolve((req.result || []).map((k) => Number(k)).filter((n) => !isNaN(n)));
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function downloadSurahAudioOffline(
  surahNumber: number,
  ayahs: Ayah[],
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<boolean> {
  if (!ayahs || ayahs.length === 0) return false;
  const total = ayahs.length;
  let done = 0;
  let failed = 0;

  // Check which ayahs are already stored cleanly
  const db = await openDB().catch(() => null);
  const existingKeys = new Set<string>();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_AUDIO, 'readonly');
        const idx = tx.objectStore(STORE_AUDIO).index('surahNumber');
        const req = idx.getAll(surahNumber);
        req.onsuccess = () => {
          (req.result || []).forEach((item: any) => {
            const hasValidBytes =
              (item?.data instanceof ArrayBuffer && item.data.byteLength >= 512) ||
              (item?.blob instanceof Blob && item.blob.size >= 512);
            if (item?.audioKey && hasValidBytes) {
              existingKeys.add(String(item.audioKey));
            }
          });
          resolve();
        };
        req.onerror = () => resolve();
      });
    } catch {}
  }

  // Batch fetch 3 ayahs at a time (stable for mobile 4G + Cordova native bridge)
  const CONCURRENCY = 3;
  for (let i = 0; i < ayahs.length; i += CONCURRENCY) {
    if (signal?.aborted) return false;
    const chunk = ayahs.slice(i, i + CONCURRENCY);
    await Promise.all(
      chunk.map(async (ayah) => {
        if (signal?.aborted) return;
        const audioKey = `${surahNumber}_${ayah.numberInSurah}`;
        if (existingKeys.has(audioKey)) {
          done++;
          onProgress?.(done, total);
          return;
        }
        try {
          const buffer = await downloadSingleAudioBuffer(surahNumber, ayah, signal);
          if (signal?.aborted) return;
          await saveOfflineAyahAudio(surahNumber, ayah.numberInSurah, buffer, 'audio/mpeg');
          done++;
          onProgress?.(done, total);
        } catch (err) {
          if ((err as Error)?.name === 'AbortError') return;
          failed++;
        }
      })
    );
  }

  if (signal?.aborted) return false;
  if (failed === 0 && done >= total) {
    await markSurahAudioDownloaded(surahNumber, total);
    return true;
  }
  return false;
}

export async function deleteOfflineSurah(surahNumber: number): Promise<void> {
  const prefix = `${surahNumber}_`;
  for (const key of memoryAudioCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryAudioCache.delete(key);
    }
  }
  try {
    localStorage.removeItem(`ibadat_quran_surah_v5_${surahNumber}`);
  } catch {}
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([STORE_SURAHS, STORE_AUDIO, STORE_META], 'readwrite');
      tx.objectStore(STORE_SURAHS).delete(surahNumber);
      tx.objectStore(STORE_META).delete(surahNumber);
      const audioStore = tx.objectStore(STORE_AUDIO);
      const idx = audioStore.index('surahNumber');
      const cursorReq = idx.openKeyCursor(IDBKeyRange.only(surahNumber));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          audioStore.delete(cursor.primaryKey);
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

export async function clearAllOfflineQuranData(): Promise<void> {
  memoryAudioCache.clear();
  if (typeof window !== 'undefined' && window.localStorage) {
    for (let s = 1; s <= 114; s++) {
      try {
        localStorage.removeItem(`ibadat_quran_surah_v5_${s}`);
      } catch {}
    }
  }
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction([STORE_SURAHS, STORE_AUDIO, STORE_META], 'readwrite');
      tx.objectStore(STORE_SURAHS).clear();
      tx.objectStore(STORE_AUDIO).clear();
      tx.objectStore(STORE_META).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}
