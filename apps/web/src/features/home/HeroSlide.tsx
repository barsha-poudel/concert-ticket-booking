import { useEffect, useRef, useState } from 'react';
import { formatDate, formatTime } from '../../lib/format.ts';
import type { Headliner } from './headliners.ts';

const SLIDE = 'duration-1200 ease-[cubic-bezier(0.76,0,0.24,1)] motion-reduce:transition-none';
const SLIDE_MS = 1200;

/** Phones get smaller files, cropped for an upright screen. */
const isPhone = () => window.matchMedia('(max-width: 639px)').matches;

interface Props {
  headliner: Headliner;
  /** Places from the one on show. -1 and 1 are just outside the screen. */
  offset: number;
  /** False when the visitor stopped the slideshow, or never wanted motion. */
  playing: boolean;
  /** Stands still for a moment, because someone is about to press a button. */
  held: boolean;
}

/** One concert: its footage over the whole screen, with its name on top. */
export function HeroSlide({ headliner, offset, playing, held }: Props) {
  const { event, clip } = headliner;
  const video = useRef<HTMLVideoElement>(null);
  const [file] = useState(() => `/videos/${clip}${isPhone() ? '-phone' : ''}`);
  const active = offset === 0;
  const near = Math.abs(offset) <= 1;
  // Only fetches what is on screen or next.
  const [wanted, setWanted] = useState(near);
  if (near && !wanted) setWanted(true);

  // Only one video plays at any time: the old one until it has left, then the new one. Chrome lowers
  // the whole page from 60 to 30 frames per second while two are playing, and the slide stutters.
  const [onStage, setOnStage] = useState(active);
  useEffect(() => {
    const slid = setTimeout(() => setOnStage(active), SLIDE_MS);
    return () => clearTimeout(slid);
  }, [active]);

  const moving = onStage && playing && !held;
  useEffect(() => {
    // A phone in low power mode refuses to play. The still picture stays, which is fine.
    if (moving) video.current?.play().catch(() => {});
    else video.current?.pause();
  }, [moving]);

  return (
    <li
      aria-hidden={!active}
      className={`absolute inset-0 overflow-hidden bg-night transition-transform will-change-transform ${SLIDE}`}
      style={{
        transform: `translate3d(${offset * 100}%, 0, 0)`,
        visibility: near ? 'visible' : 'hidden',
      }}
    >
      <video
        ref={video}
        // Moves slower than its frame, like the view from a passing train.
        className={`size-full object-cover transition-transform will-change-transform ${SLIDE}`}
        style={{ transform: `translate3d(${offset * -35}%, 0, 0)` }}
        src={`${file}.mp4`}
        poster={wanted ? `${file}.jpg` : undefined}
        preload={wanted && playing && offset >= 0 ? 'auto' : 'none'}
        muted
        loop
        playsInline
        disablePictureInPicture
        aria-hidden="true"
        tabIndex={-1}
      />
      {/* Leaves room for the button and the lines, which belong to the hero and do not slide. */}
      <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-night via-night/55 via-55% to-transparent pt-40 pb-36 sm:pb-41 lg:pb-44">
        <div
          className={`page transition-[opacity,translate] ease-out motion-reduce:transition-none ${
            active
              ? 'translate-y-0 opacity-100 delay-700 duration-700'
              : 'translate-y-4 opacity-0 duration-300'
          }`}
        >
          <h1 className="display text-4xl sm:text-5xl lg:text-[min(5rem,10svh)]">{event.artist}</h1>
          <p className="mt-3 leading-snug text-white/90 lg:mt-4 lg:text-xl">
            {formatDate(event.startsAt, event.timeZone)},{' '}
            {formatTime(event.startsAt, event.timeZone)}
            <br />
            {event.venue}, {event.city}
          </p>
        </div>
      </div>
    </li>
  );
}
