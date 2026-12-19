/**
 * Google Identity Services (GIS) helper for ID Token retrieval.
 * Loaded strictly on user interaction (never render-blocking in <head>).
 */

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            nonce?: string;
            ux_mode?: 'popup' | 'redirect';
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
          }) => void;
          prompt: (momentListener?: (notification: {
            isNotDisplayed: () => boolean;
            isSkippedMoment: () => boolean;
            getNotDisplayedReason: () => string;
            getSkippedReason: () => string;
          }) => void) => void;
          renderButton: (parent: HTMLElement, options: Record<string, unknown>) => void;
        };
      };
    };
  }
}

let gisScriptPromise: Promise<void> | null = null;

export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Lingkungan browser diperlukan.'));
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Gagal memuat layanan autentikasi Google. Periksa koneksi internet Anda.'));
    };
    document.body.appendChild(script);
  });

  return gisScriptPromise;
}

export async function generateCryptoNonce(): Promise<{ rawNonce: string; hashedNonce: string }> {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const rawNonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawNonce));
  const hashedNonce = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
  return { rawNonce, hashedNonce };
}

export async function requestGoogleIdToken(clientId: string): Promise<{
  idToken: string;
  rawNonce: string;
}> {
  if (!clientId) {
    throw new Error('Konfigurasi Google Client ID belum tersedia.');
  }

  await loadGoogleIdentityScript();
  const { rawNonce, hashedNonce } = await generateCryptoNonce();

  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Waktu tunggu otorisasi Google habis. Silakan coba kembali.'));
      }
    }, 60_000);

    try {
      window.google!.accounts!.id!.initialize({
        client_id: clientId,
        nonce: hashedNonce,
        auto_select: false,
        cancel_on_tap_outside: true,
        callback: (response) => {
          if (settled) return;
          clearTimeout(timeout);
          settled = true;
          if (!response?.credential) {
            reject(new Error('Token Google tidak diterima.'));
            return;
          }
          resolve({ idToken: response.credential, rawNonce });
        },
      });

      window.google!.accounts!.id!.prompt((notification) => {
        if (settled) return;
        if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
          clearTimeout(timeout);
          settled = true;
          reject(
            new Error(
              'Popup akun Google tidak dapat ditampilkan oleh browser (pastikan third-party cookies / popup Google diizinkan).'
            )
          );
        }
      });
    } catch {
      clearTimeout(timeout);
      settled = true;
      reject(new Error('Gagal menginisialisasi jendela autentikasi Google.'));
    }
  });
}
