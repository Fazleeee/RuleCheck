import { useEffect, useRef, useState } from 'react';
import { LogOut, Plus, UserCheck } from 'lucide-react';
import { AuthModalTab } from './AuthModal';

interface LandingHeroProps {
  onCreateNew: () => void;
  onOpenStudio: () => void;
  hasExistingStrategies: boolean;
  userEmail: string | null;
  onOpenAuthModal: (tab: AuthModalTab) => void;
  onSignOut: () => void;
}

export function LandingHero({
  onCreateNew,
  onOpenStudio,
  hasExistingStrategies,
  userEmail,
  onOpenAuthModal,
  onSignOut,
}: LandingHeroProps) {
  const starCanvasRef = useRef<HTMLCanvasElement>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  // Respect prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Deterministic crisp cosmic starfield on #000000 canvas
  useEffect(() => {
    const canvas = starCanvasRef.current;
    if (!canvas) return;

    const drawStars = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      let seed = 88240915;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };

      const starCount = Math.min(190, Math.max(95, Math.floor((width * height) / 9200)));
      for (let i = 0; i < starCount; i++) {
        const x = rand() * width;
        const y = rand() * height * 0.92;
        const r = 0.42 + rand() * 1.05;
        const alpha = 0.14 + rand() * 0.56;
        const tintRoll = rand();

        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        if (tintRoll > 0.84) {
          ctx.fillStyle = `rgba(192, 132, 252, ${alpha})`;
        } else if (tintRoll > 0.7) {
          ctx.fillStyle = `rgba(165, 180, 252, ${alpha})`;
        } else {
          ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        }
        ctx.fill();
      }
    };

    drawStars();
    const observer = new ResizeObserver(() => drawStars());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      data-testid="landing-hero-view"
      className="relative min-h-[100dvh] w-full overflow-x-hidden bg-black text-white flex flex-col"
    >
      {/* Layer 1: Cosmic Starfield Canvas */}
      <canvas
        ref={starCanvasRef}
        aria-hidden="true"
        data-testid="hero-starfield-canvas"
        className="absolute inset-0 w-full h-full pointer-events-none select-none"
      />

      {/* Layer 2: Web3 EOS Cosmic Violet-Indigo Radial Vortex */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[620px] pointer-events-none select-none overflow-hidden"
      >
        <div
          className="absolute left-1/2 -translate-x-1/2 -top-[230px] w-[1480px] h-[560px] rounded-[100%]"
          style={{
            background:
              'radial-gradient(ellipse 62% 50% at 50% 62%, rgba(139, 44, 245, 0.38) 0%, rgba(79, 70, 229, 0.18) 42%, rgba(0, 0, 0, 0) 76%)',
          }}
        />
        <div
          className="absolute left-1/2 -translate-x-1/2 top-[130px] w-[1580px] h-[700px] rounded-[100%] border-t border-purple-400/30"
          style={{
            boxShadow:
              '0 -26px 96px rgba(139, 44, 245, 0.42), inset 0 20px 64px rgba(168, 85, 247, 0.16)',
          }}
        />
      </div>

      {/* Layer 3: Zapline Planet Rim Video Loop */}
      {!reducedMotion && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 flex justify-center pointer-events-none select-none overflow-hidden"
          style={{
            maskImage: 'linear-gradient(to bottom, black 48%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 48%, transparent 100%)',
          }}
        >
          <div className="relative w-full max-w-[1480px] h-[300px] sm:h-auto">
            <video
              src="/zapline-planet-rim.mp4"
              autoPlay
              muted
              loop
              playsInline
              onLoadedData={() => setVideoReady(true)}
              onCanPlay={() => setVideoReady(true)}
              style={{
                mixBlendMode: 'screen',
                transition: 'opacity 850ms ease',
              }}
              className={`w-full h-full sm:h-auto sm:max-h-[560px] object-cover object-top ${
                videoReady ? 'opacity-95' : 'opacity-0'
              }`}
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black via-transparent to-black opacity-75" />
          </div>
        </div>
      )}

      {/* Clean Minimal Top Navbar: Brand Left, Auth Controls Right */}
      <header className="relative z-20 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4 sm:pt-5 anim-hero-nav">
        <div className="flex items-center justify-between gap-3">
          {/* Left: Brand Logo */}
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/favicon.png"
              alt="RuleCheck Logo"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-cover border border-purple-400/40 shadow-[0_0_18px_rgba(139,44,245,0.45)]"
            />
            <span className="text-base sm:text-lg font-extrabold tracking-tight text-white">
              RuleCheck
            </span>
          </div>

          {/* Right: Studio Link (Desktop) + Sign In / Sign Up OR User Email + Sign Out */}
          <div className="flex items-center gap-2 min-w-0">
            {hasExistingStrategies && (
              <button
                type="button"
                data-testid="nav-studio-btn"
                onClick={onOpenStudio}
                className="hidden sm:inline-flex items-center px-3.5 h-9 rounded-full text-xs font-medium text-zinc-300 hover:text-white transition-colors shrink-0"
              >
                Studio
              </button>
            )}

            {userEmail ? (
              <div className="flex items-center gap-2 min-w-0">
                <span
                  data-testid="landing-user-email"
                  className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-white/[0.06] border border-white/10 text-xs font-medium text-purple-200 max-w-[210px] truncate"
                >
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">{userEmail}</span>
                </span>
                <button
                  type="button"
                  data-testid="landing-signout-btn"
                  onClick={onSignOut}
                  className="h-9 px-3.5 sm:px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs sm:text-[13px] font-semibold text-zinc-100 hover:text-white flex items-center gap-1.5 shrink-0 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="landing-signin-btn"
                  onClick={() => onOpenAuthModal('signin')}
                  className="h-9 px-3.5 sm:px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs sm:text-[13px] font-semibold text-zinc-100 hover:text-white transition-colors"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  data-testid="landing-signup-btn"
                  onClick={() => onOpenAuthModal('signup')}
                  className="h-9 px-4 rounded-full bg-white text-zinc-950 hover:bg-zinc-100 text-xs sm:text-[13px] font-semibold shadow-[0_0_20px_rgba(255,255,255,0.22)] transition-all"
                >
                  Sign Up
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Proportional Centered Hero Centerpiece */}
      <section className="relative z-10 flex-1 flex flex-col items-center justify-center max-w-4xl mx-auto px-4 pt-6 pb-12 sm:pb-16 text-center">
        <div className="anim-hero-headline space-y-4 sm:space-y-5 max-w-full">
          {/* Translucent Pill Badge */}
          <div className="inline-flex items-center justify-center gap-2 px-3 sm:px-3.5 py-1 max-w-full rounded-full bg-white/[0.05] border border-purple-400/30 backdrop-blur-md text-[10px] sm:text-[11px] font-mono font-medium tracking-wide text-purple-200">
            <span
              className="w-1.5 h-1.5 rounded-full bg-[#c084fc] shadow-[0_0_8px_rgba(192,132,252,0.9)] shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">
              Rule-Based Crypto Backtester · Anti Look-Ahead Engine
            </span>
          </div>

          {/* Metallic Silver-White + Electric Violet Display Headline */}
          <h1 className="text-[32px] leading-[1.12] sm:text-6xl md:text-[68px] sm:leading-[1.08] font-extrabold tracking-tight">
            <span className="block">
              <span className="bg-gradient-to-b from-[#c084fc] to-[#8b2cf5] bg-clip-text text-transparent">
                RuleCheck
              </span>{' '}
              <span className="bg-gradient-to-b from-[#ffffff] to-[#a1a1aa] bg-clip-text text-transparent">
                Backtest Smarter,
              </span>
            </span>
            <span className="block mt-1 bg-gradient-to-b from-[#ffffff] to-[#a1a1aa] bg-clip-text text-transparent">
              Faster, Safer.
            </span>
          </h1>

          {/* Crisp #9ca3af Subtitle */}
          <p className="text-sm sm:text-base text-[#9ca3af] max-w-xl mx-auto leading-relaxed px-1 sm:px-0">
            Rancang aturan rasio indikator teknikal kripto di Studio 3-Panel interaktif,
            uji terhadap data pasar historis tanpa kode, dan ekspor laporan PDF instan.
          </p>
        </div>

        {/* Single Centered Glowing White CTA */}
        <div className="anim-hero-cta w-full flex justify-center pt-7 sm:pt-8">
          <button
            type="button"
            data-testid="hero-create-new-btn"
            onClick={onCreateNew}
            className="w-full max-w-[260px] sm:w-auto rounded-full bg-white text-zinc-950 font-semibold px-8 h-11 sm:h-12 text-sm flex items-center justify-center gap-2 shadow-[0_0_32px_rgba(255,255,255,0.38)] hover:shadow-[0_0_44px_rgba(168,85,247,0.58)] transition-all"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
            Create New
          </button>
        </div>
      </section>
    </div>
  );
}
