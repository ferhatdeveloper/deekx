/** Bağlantı sırasında ekran kaydı (Alpemix benzeri — bilgisayara kaydet). */

export type RecorderState = 'idle' | 'requesting' | 'recording' | 'stopping';

type Active = {
  stream: MediaStream;
  recorder: MediaRecorder;
  chunks: Blob[];
  startedAt: number;
  peerLabel: string;
};

let active: Active | null = null;
let state: RecorderState = 'idle';

const PREF_KEY = 'deekx.autoRecordOnConnect';

export function getAutoRecordPref(): boolean {
  try {
    const v = localStorage.getItem(PREF_KEY);
    // Varsayılan KAPALI — WebView getDisplayMedia diyaloğu (tauri.localhost)
    // uzak masaüstü bağlantısı değildir; kullanıcı istemeden açılmasın.
    if (v === null) return false;
    return v === '1';
  } catch {
    return false;
  }
}

export function setAutoRecordPref(on: boolean) {
  try {
    localStorage.setItem(PREF_KEY, on ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export function getRecorderState(): RecorderState {
  return state;
}

export function isRecording(): boolean {
  return state === 'recording' && !!active;
}

function pickMime(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) {
      return c;
    }
  }
  return 'video/webm';
}

function fileName(peerLabel: string) {
  const d = new Date();
  const stamp = [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
    '-',
    String(d.getHours()).padStart(2, '0'),
    String(d.getMinutes()).padStart(2, '0'),
    String(d.getSeconds()).padStart(2, '0'),
  ].join('');
  const safe = (peerLabel || 'oturum').replace(/[^\w\-ğüşıöçĞÜŞİÖÇ]+/gi, '_').slice(0, 40);
  return `Deekx-${stamp}-${safe}.webm`;
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Yerel oturum kaydı (WebView getDisplayMedia) — uzak masaüstü paylaşımı DEĞİL.
 * OS/WebView güvenlik diyaloğu atlanamaz; mümkünse tüm ekranı tercih eder.
 */
export async function startSessionRecording(peerLabel: string): Promise<{ ok: boolean; error?: string }> {
  if (active) {
    return { ok: false, error: 'Zaten kayıt yapılıyor' };
  }
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
    return { ok: false, error: 'Bu ortamda ekran kaydı desteklenmiyor' };
  }

  state = 'requesting';
  try {
    // Chromium tercihleri: tüm ekran; diyalog OS güvenlik nedeniyle yine çıkabilir
    const displayOpts = {
      video: {
        frameRate: 15,
        displaySurface: 'monitor',
      },
      audio: false,
      preferCurrentTab: false,
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'exclude',
      monitorTypeSurfaces: 'include',
    } as DisplayMediaStreamOptions;
    const stream = await navigator.mediaDevices.getDisplayMedia(displayOpts);

    const mime = pickMime();
    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: 2_500_000,
    });

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    stream.getVideoTracks()[0]?.addEventListener('ended', () => {
      void stopSessionRecording();
    });

    active = {
      stream,
      recorder,
      chunks,
      startedAt: Date.now(),
      peerLabel: peerLabel || 'oturum',
    };
    recorder.start(1000);
    state = 'recording';
    return { ok: true };
  } catch (e) {
    state = 'idle';
    active = null;
    const msg = e instanceof Error ? e.message : 'Kayıt başlatılamadı';
    if (/Permission|NotAllowed|denied/i.test(msg)) {
      return { ok: false, error: 'Ekran paylaşımı reddedildi' };
    }
    return { ok: false, error: msg };
  }
}

export async function stopSessionRecording(): Promise<{
  ok: boolean;
  fileName?: string;
  durationSec?: number;
  error?: string;
}> {
  if (!active) {
    state = 'idle';
    return { ok: false, error: 'Aktif kayıt yok' };
  }

  state = 'stopping';
  const cur = active;
  active = null;

  const durationSec = Math.round((Date.now() - cur.startedAt) / 1000);
  const name = fileName(cur.peerLabel);

  return new Promise((resolve) => {
    const finish = () => {
      try {
        cur.stream.getTracks().forEach((t) => t.stop());
      } catch {
        /* ignore */
      }
      const blob = new Blob(cur.chunks, { type: cur.recorder.mimeType || 'video/webm' });
      if (blob.size < 100) {
        state = 'idle';
        resolve({ ok: false, error: 'Kayıt boş — ekran seçilmemiş olabilir' });
        return;
      }
      downloadBlob(blob, name);
      state = 'idle';
      resolve({ ok: true, fileName: name, durationSec });
    };

    if (cur.recorder.state === 'inactive') {
      finish();
      return;
    }
    cur.recorder.onstop = () => finish();
    try {
      cur.recorder.stop();
    } catch {
      finish();
    }
  });
}

export function recordingElapsedSec(): number {
  if (!active) return 0;
  return Math.floor((Date.now() - active.startedAt) / 1000);
}

export function recordingPeerLabel(): string {
  return active?.peerLabel || '';
}
