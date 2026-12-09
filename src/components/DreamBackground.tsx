import React, { useEffect, useRef } from 'react';

interface Star {
  x: number;
  y: number;
  r: number;
  baseAlpha: number;
  twinkleSpeed: number;
  phase: number;
  tint: string;
}

interface FloatingParticle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  tint: string;
}

export function DreamBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const starTints = ['#F8FAFC', '#E9D5FF', '#FBCFE8', '#C4B5FD'];
    const particleTints = ['#C4B5FD', '#F4A9C8', '#A78BFA', '#FBCFE8'];

    const stars: Star[] = Array.from({ length: 110 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.6 + Math.random() * 1.5,
      baseAlpha: 0.22 + Math.random() * 0.58,
      twinkleSpeed: 0.6 + Math.random() * 1.6,
      phase: Math.random() * Math.PI * 2,
      tint: starTints[Math.floor(Math.random() * starTints.length)],
    }));

    const particles: FloatingParticle[] = Array.from({ length: 34 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.5 + Math.random() * 3.5,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -0.1 - Math.random() * 0.24,
      alpha: 0.1 + Math.random() * 0.22,
      tint: particleTints[Math.floor(Math.random() * particleTints.length)],
    }));

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const elapsed = (now - start) / 1000;
      ctx.clearRect(0, 0, width, height);

      // Soft ambient nebula glows (midnight blue -> dark purple -> lavender/pink)
      const orb1X = width * 0.2 + Math.sin(elapsed * 0.09) * (prefersReducedMotion ? 0 : 40);
      const orb1Y = height * 0.22 + Math.cos(elapsed * 0.07) * (prefersReducedMotion ? 0 : 30);
      const grad1 = ctx.createRadialGradient(orb1X, orb1Y, 0, orb1X, orb1Y, width * 0.48);
      grad1.addColorStop(0, 'rgba(139, 92, 246, 0.16)');
      grad1.addColorStop(0.55, 'rgba(67, 36, 128, 0.08)');
      grad1.addColorStop(1, 'transparent');
      ctx.fillStyle = grad1;
      ctx.fillRect(0, 0, width, height);

      const orb2X = width * 0.8 + Math.cos(elapsed * 0.08) * (prefersReducedMotion ? 0 : 45);
      const orb2Y = height * 0.72 + Math.sin(elapsed * 0.06) * (prefersReducedMotion ? 0 : 35);
      const grad2 = ctx.createRadialGradient(orb2X, orb2Y, 0, orb2X, orb2Y, width * 0.45);
      grad2.addColorStop(0, 'rgba(244, 169, 200, 0.14)');
      grad2.addColorStop(0.5, 'rgba(88, 28, 135, 0.08)');
      grad2.addColorStop(1, 'transparent');
      ctx.fillStyle = grad2;
      ctx.fillRect(0, 0, width, height);

      // Glowing stars
      for (const s of stars) {
        const twinkle = prefersReducedMotion
          ? 0.85
          : 0.55 + 0.45 * Math.sin(elapsed * s.twinkleSpeed + s.phase);
        ctx.save();
        ctx.globalAlpha = s.baseAlpha * twinkle;
        ctx.fillStyle = s.tint;
        ctx.shadowColor = s.tint;
        ctx.shadowBlur = s.r * 4;
        ctx.beginPath();
        ctx.arc(s.x % width, s.y % height, s.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Floating dreamy particles
      for (const p of particles) {
        if (!prefersReducedMotion) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y < -15) {
            p.y = height + 15;
            p.x = Math.random() * width;
          }
          if (p.x < -15) p.x = width + 15;
          if (p.x > width + 15) p.x = -15;
        }
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.tint;
        ctx.shadowColor = p.tint;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{
        background:
          'radial-gradient(circle at 20% 15%, #1B133D 0%, #0D0B21 48%, #070A19 100%)',
      }}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="h-full w-full block" />
    </div>
  );
}
