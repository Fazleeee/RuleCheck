import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  Mail,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type AuthModalTab = 'signin' | 'signup';

interface AuthModalProps {
  isOpen: boolean;
  initialTab: AuthModalTab;
  onClose: () => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function translateAuthError(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Email atau password yang Anda masukkan salah.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email belum diverifikasi. Silakan cek kotak masuk email Anda terlebih dahulu.';
  }
  if (lower.includes('user already registered')) {
    return 'Email ini sudah terdaftar. Silakan pindah ke tab Sign In untuk masuk.';
  }
  if (lower.includes('password should be at least')) {
    return 'Password minimal harus terdiri dari 6 karakter.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Terlalu banyak percobaan dalam waktu singkat. Coba lagi beberapa saat.';
  }
  return 'Permintaan autentikasi gagal diproses. Periksa koneksi atau kredensial Anda.';
}

export function AuthModal({ isOpen, initialTab, onClose }: AuthModalProps) {
  const [tab, setTab] = useState<AuthModalTab>(initialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [infoText, setInfoText] = useState<string | null>(null);

  const emailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setErrorText(null);
    setInfoText(null);
    let timer: number | undefined;
    if (typeof window !== 'undefined' && window.innerWidth >= 768) {
      timer = window.setTimeout(() => emailInputRef.current?.focus(), 20);
    }
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const switchTab = (nextTab: AuthModalTab) => {
    setTab(nextTab);
    setErrorText(null);
    setInfoText(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    setInfoText(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
      setErrorText('Masukkan alamat email yang valid (contoh: nama@domain.com).');
      return;
    }
    if (password.length < 6) {
      setErrorText('Password minimal harus terdiri dari 6 karakter.');
      return;
    }
    if (tab === 'signup' && password !== confirmPassword) {
      setErrorText('Konfirmasi password tidak cocok dengan password utama.');
      return;
    }

    if (!isSupabaseConfigured || !supabase) {
      setErrorText(
        'Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY pada file frontend/.env terlebih dahulu.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      if (tab === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          setErrorText(translateAuthError(error.message));
          return;
        }
        onClose();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });
        if (error) {
          setErrorText(translateAuthError(error.message));
          return;
        }
        if (data.session) {
          onClose();
        } else {
          setInfoText(
            'Pendaftaran berhasil! Silakan cek inbox email Anda untuk konfirmasi akun sebelum melakukan Sign In.'
          );
          setPassword('');
          setConfirmPassword('');
        }
      }
    } catch {
      setErrorText('Gagal terhubung ke layanan autentikasi Supabase.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tab === 'signin' ? 'Sign In ke RuleCheck' : 'Sign Up Akun RuleCheck'}
        data-testid="auth-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl border border-subtle bg-[#111116] shadow-xl"
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-4 border-b border-subtle flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">
              {tab === 'signin' ? 'Sign In ke RuleCheck' : 'Buat Akun RuleCheck'}
            </h2>
            <p className="text-xs text-fg-muted mt-0.5">
              Sinkronkan strategi backtest otomatis lintas perangkat
            </p>
          </div>
          <button
            type="button"
            data-testid="auth-modal-close"
            onClick={onClose}
            aria-label="Tutup modal autentikasi"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-fg-muted hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="px-5 pt-4">
          <div
            role="tablist"
            aria-label="Pilih Sign In atau Sign Up"
            className="grid grid-cols-2 p-1 rounded-xl bg-[#0b0b0e] border border-subtle"
          >
            <button
              type="button"
              role="tab"
              data-testid="auth-tab-signin"
              aria-selected={tab === 'signin'}
              onClick={() => switchTab('signin')}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'signin'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-fg-muted hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              data-testid="auth-tab-signup"
              aria-selected={tab === 'signup'}
              onClick={() => switchTab('signup')}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'signup'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-fg-muted hover:text-white'
              }`}
            >
              Sign Up
            </button>
          </div>
        </div>

        {/* Helpful Setup Guide when .env is not configured yet */}
        {!isSupabaseConfigured && (
          <div
            data-testid="supabase-unconfigured-guide"
            className="mx-5 mt-4 rounded-xl border border-accent-border bg-accent-subtle p-3.5 text-xs text-purple-100 space-y-1.5"
          >
            <div className="flex items-center gap-1.5 font-semibold text-white">
              <Info className="w-3.5 h-3.5 text-accent shrink-0" aria-hidden="true" />
              Mode Tamu (Guest Mode) Aktif
            </div>
            <p className="text-[11px] text-fg-secondary leading-relaxed">
              Untuk mengaktifkan login cloud, salin{' '}
              <code className="px-1 py-0.5 rounded bg-black/40 font-mono text-purple-200">
                frontend/.env.example
              </code>{' '}
              menjadi{' '}
              <code className="px-1 py-0.5 rounded bg-black/40 font-mono text-purple-200">
                frontend/.env
              </code>
              , isi <code className="font-mono">VITE_SUPABASE_URL</code> &amp;{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>, lalu jalankan{' '}
              <code className="font-mono">supabase/schema.sql</code>. Tanpa login,
              strategi tetap tersimpan otomatis di browser ini.
            </p>
          </div>
        )}

        {/* Email & Password Form */}
        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4">
          <div>
            <label
              htmlFor="auth-email-input"
              className="block text-xs font-medium text-fg-secondary mb-1.5"
            >
              Email
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-fg-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={emailInputRef}
                id="auth-email-input"
                data-testid="auth-email-input"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#0b0b0e] border border-subtle text-sm text-white placeholder:text-fg-muted focus:outline-none focus:border-accent transition-colors"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="auth-password-input"
              className="block text-xs font-medium text-fg-secondary mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 text-fg-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="auth-password-input"
                data-testid="auth-password-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete={tab === 'signin' ? 'current-password' : 'new-password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full h-10 pl-9 pr-10 rounded-lg bg-[#0b0b0e] border border-subtle text-sm text-white placeholder:text-fg-muted focus:outline-none focus:border-accent transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-fg-muted hover:text-white"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {tab === 'signup' && (
            <div>
              <label
                htmlFor="auth-confirm-password-input"
                className="block text-xs font-medium text-fg-secondary mb-1.5"
              >
                Konfirmasi Password
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-fg-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="auth-confirm-password-input"
                  data-testid="auth-confirm-password-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi password"
                  className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#0b0b0e] border border-subtle text-sm text-white placeholder:text-fg-muted focus:outline-none focus:border-accent transition-colors"
                />
              </div>
            </div>
          )}

          {errorText && (
            <div
              role="alert"
              data-testid="auth-error-alert"
              className="rounded-lg border border-loss-border bg-loss-bg p-3 flex items-start gap-2 text-xs text-loss"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorText}</span>
            </div>
          )}

          {infoText && (
            <div
              role="status"
              data-testid="auth-info-alert"
              className="rounded-lg border border-profit-border bg-profit-bg p-3 flex items-start gap-2 text-xs text-profit"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{infoText}</span>
            </div>
          )}

          <button
            type="submit"
            data-testid="auth-submit-btn"
            disabled={isSubmitting}
            className="w-full h-10 rounded-full btn-fintech-primary disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Memproses...</span>
              </>
            ) : (
              <span>{tab === 'signin' ? 'Sign In' : 'Sign Up'}</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
