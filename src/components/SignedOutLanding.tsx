import { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

const HERO_IMAGE = '/src/assets/images/hero_sheet_memory_1798002387122.jpg';

export function SignedOutLanding({ onSignIn, isSigningIn, notice }: SignedOutLandingProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <header className="w-full border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <span className="font-display text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0">
            NalarSheet
          </span>
          <div className="hidden md:flex items-center gap-6 text-sm text-ink-secondary">
            <a href="#cara-kerja" className="hover:text-ink transition-colors whitespace-nowrap shrink-0">
              Cara Kerja
            </a>
            <a href="#penyimpanan" className="hover:text-ink transition-colors whitespace-nowrap shrink-0">
              Penyimpanan
            </a>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            disabled={isSigningIn}
            className="whitespace-nowrap shrink-0 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
          >
            {isSigningIn ? 'Menghubungkan...' : 'Masuk dengan Google'}
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-12 lg:py-16">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-xs font-medium text-ink-muted">
              Google Sheets · Ekspor Python &amp; HTML/CSS/JS
            </p>
            <h1 className="mt-4 font-display text-[clamp(2.2rem,4vw,3.35rem)] font-semibold leading-[1.1] tracking-tight text-ink text-balance">
              AI yang belajar dari setiap percakapan Anda
            </h1>
            <p className="mt-5 max-w-xl text-[15.5px] leading-[1.65] text-ink-secondary">
              Ajarkan fakta, prosedur, preferensi, atau aturan kerja langsung lewat obrolan biasa.
              Setiap pengetahuan baru tercatat rapi di Google Sheets milik Anda dan langsung dipakai
              untuk menjawab percakapan berikutnya.
            </p>

            <div className="mt-8 flex flex-col items-start gap-3">
              <button
                type="button"
                className="gsi-material-button"
                onClick={onSignIn}
                disabled={isSigningIn}
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {isSigningIn ? 'Menghubungkan ke Google...' : 'Sign in with Google'}
                  </span>
                </div>
              </button>
              <p className="text-xs leading-relaxed text-ink-muted">
                Masuk untuk membuat atau menghubungkan spreadsheet Google Sheets tempat memori AI
                dan riwayat percakapan Anda disimpan.
              </p>
              {notice && (
                <p className="mt-1 text-xs font-medium text-red-700" role="alert">
                  {notice}
                </p>
              )}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] overflow-hidden rounded-2xl border border-line bg-surface">
              {!imgFailed ? (
                <img
                  src={HERO_IMAGE}
                  alt="Ilustrasi lembaran grid Google Sheets yang terhubung menjadi jaringan pengetahuan AI"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full min-h-[300px] flex-col items-center justify-center bg-gradient-to-br from-[#F7F8FA] via-[#EEF6F3] to-[#E2ECE8] p-8 text-center">
                  <FileSpreadsheet className="h-12 w-12 text-accent" />
                  <p className="mt-4 font-display text-lg font-semibold text-ink">
                    Memori AI di Google Sheets
                  </p>
                  <p className="mt-1 max-w-xs text-sm text-ink-secondary">
                    Pengetahuan tersimpan rapi dalam tab Pengetahuan dan Percakapan milik Anda.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        <section
          id="cara-kerja"
          className="mt-16 grid grid-cols-1 gap-8 border-t border-line pt-10 md:grid-cols-3"
        >
          <div>
            <p className="text-xs font-medium text-ink-muted">01. Ajarkan lewat obrolan</p>
            <h2 className="mt-2 font-display text-base font-semibold text-ink">
              Ekstraksi pengetahuan otomatis
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              Saat Anda menyampaikan fakta, definisi, atau koreksi dalam percakapan, AI langsung
              mengubahnya menjadi baris memori terstruktur.
            </p>
          </div>
          <div id="penyimpanan">
            <p className="text-xs font-medium text-ink-muted">02. Milik Anda sepenuhnya</p>
            <h2 className="mt-2 font-display text-base font-semibold text-ink">
              Tersimpan di Google Sheets
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              Seluruh memori dan riwayat chat tersimpan di dua tab Google Sheets pribadi sehingga
              dapat dibuka, disunting, atau dicadangkan kapan saja.
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-ink-muted">03. Siap dikembangkan</p>
            <h2 className="mt-2 font-display text-base font-semibold text-ink">
              Ekspor Python &amp; Web
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
              Unduh skrip Python maupun satu berkas HTML/CSS/JS yang sudah berisi memori Anda untuk
              eksperimen dan pengembangan lanjutan.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
