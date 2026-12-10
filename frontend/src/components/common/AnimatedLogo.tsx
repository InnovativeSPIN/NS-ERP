import type { CSSProperties } from 'react';
import text from '@/assets/logo/text.png';
import seg1 from '@/assets/logo/seg-1.png';
import seg2 from '@/assets/logo/seg-2.png';
import seg3 from '@/assets/logo/seg-3.png';
import seg4 from '@/assets/logo/seg-4.png';
import seg5 from '@/assets/logo/seg-5.png';
import seg6 from '@/assets/logo/seg-6.png';

// Clockwise from top-left, each with the off-screen point it flies in from (x, y, turn)
const SEGMENTS = [
  { src: seg1, x: '-75vw', y: '-70vh', r: '-120deg' },
  { src: seg2, x: '70vw', y: '-75vh', r: '110deg' },
  { src: seg3, x: '90vw', y: '-5vh', r: '140deg' },
  { src: seg4, x: '75vw', y: '75vh', r: '-110deg' },
  { src: seg5, x: '5vw', y: '90vh', r: '120deg' },
  { src: seg6, x: '-90vw', y: '10vh', r: '-140deg' },
];
const JOIN = (i: number) => 0.3 + i * 0.45; // seconds until piece i starts flying in

// The NS-ERP logo intro: the six ring pieces fly in from outside the screen one by one and lock into place, the lettering
// sweeps in, a glint runs across it and a soft pulse rings out; then the logo floats. Styles live in styles/index.css.
// `className` sets the width. Devices asking for less motion get the still logo.
export default function AnimatedLogo({ className = 'w-[min(72vw,420px)]' }: { className?: string }) {
  // The pieces share one 1140:845 box so they land exactly where the artwork has them
  return (
      <div className={`relative aspect-[1140/845] ${className} motion-safe:animate-[logo-float_6s_ease-in-out_5.7s_infinite]`}>
        <span aria-hidden="true" className="logo-spotlight absolute left-[63%] top-1/2 h-[120%] w-[120%] -translate-x-1/2 -translate-y-1/2 rounded-full" />

        <div aria-hidden="true" className="absolute left-[26.3%] top-[0.2%] aspect-square w-[73.7%]">
          <span className="logo-pulse absolute inset-[8%] rounded-full border-2 border-amber-200/70" />
          <span className="logo-pulse absolute inset-[16%] rounded-full border border-amber-100/60" />
          {SEGMENTS.map(({ src, x, y, r }, i) => (
            <img
              key={src}
              src={src}
              alt=""
              className="logo-seg absolute inset-0 h-full w-full"
              style={{ '--x': x, '--y': y, '--r': r, animationDelay: `${JOIN(i)}s` } as CSSProperties}
            />
          ))}
        </div>

        <div className="absolute left-[-0.9%] top-[37.3%] w-[79%]">
          <img src={text} alt="NS-ERP" className="logo-text block w-full" />
          <span aria-hidden="true" className="logo-glint absolute inset-0" style={{ WebkitMaskImage: `url(${text})`, maskImage: `url(${text})` }} />
        </div>
      </div>
  );
}
