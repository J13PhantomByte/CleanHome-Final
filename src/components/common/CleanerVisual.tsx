import React, { useRef, useEffect } from 'react';
import { ShieldCheck } from 'lucide-react';

interface CleanerVisualProps {
  className?: string;
}

export const CleanerVisual: React.FC<CleanerVisualProps> = ({ className = 'w-full h-full' }) => {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    video.muted = true;
    video.defaultMuted = true;

    if (prefersReducedMotion) {
      video.pause();
      return;
    }

    const playVideo = () => {
      try {
        if (typeof video.play === 'function') {
          const playPromise = video.play();
          if (playPromise !== undefined && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {
              video.muted = true;
              if (typeof video.play === 'function') {
                video.play().catch(() => {});
              }
            });
          }
        }
      } catch {
        // Safe suppression for headless or legacy environments
      }
    };

    playVideo();

    const handlePause = () => {
      if (prefersReducedMotion) return;
      try {
        if (typeof video.play === 'function') {
          video.play().catch(() => {});
        }
      } catch {
        // Safe suppression
      }
    };

    video.addEventListener('pause', handlePause);
    return () => {
      video.removeEventListener('pause', handlePause);
    };
  }, []);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-[#173C32] shadow-lg select-none pointer-events-none transform-gpu ${className}`}
      onContextMenu={(e) => e.preventDefault()}
      aria-hidden="true"
    >
      {/* Background Video (Continuous loop, unclickable, unpauseable, muted, responsive, hardware-accelerated) */}
      <video
        ref={videoRef}
        src="/assets/aistudio/video_d965927b.mp4"
        autoPlay
        loop
        muted
        playsInline
        controls={false}
        disablePictureInPicture
        disableRemotePlayback
        preload="metadata"
        className="w-full h-full object-cover object-center transform-gpu"
      />

      {/* Protective Ambient Vignette & Gradient Overlays */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#173C32]/90 via-[#173C32]/25 to-transparent pointer-events-none" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#173C32]/30 via-transparent to-transparent pointer-events-none" />

      {/* Top Left Label (Clean static label, no decorative pulsing dot) */}
      <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-10 pointer-events-none">
        <span className="inline-flex items-center px-3 py-1 rounded-md text-[11px] font-semibold bg-[#173C32]/85 text-[#F6F2E9] backdrop-blur-md border border-white/20">
          Aktivitas Tim Kebersihan
        </span>
      </div>

      {/* Bottom Floating Info Bar */}
      <div className="absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-4 z-10 p-3 sm:p-3.5 rounded-xl bg-[#173C32]/85 backdrop-blur-md border border-white/15 text-[#F6F2E9] shadow-md pointer-events-none">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#245746] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-[#A6E3C6]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs sm:text-sm font-bold text-white leading-tight">
              Petugas Profesional & Terlatih
            </p>
            <p className="text-[10px] sm:text-[11px] text-[#A6E3C6] leading-tight">
              Peralatan bersih dan cairan higienis ramah lingkungan
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
