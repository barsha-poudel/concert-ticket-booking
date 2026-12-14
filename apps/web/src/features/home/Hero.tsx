import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { buttonStyle } from '../../components/Button.tsx';
import { HeroSlide } from './HeroSlide.tsx';
import type { Headliner } from './headliners.ts';

const SHOW_MS = 6000;
const SWIPE_PX = 40;

/** People who asked for less motion or less data start with a still picture, and can press play. */
function prefersStill(): boolean {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  return (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches || connection?.saveData === true
  );
}

/** One concert at a time fills the screen, also behind the see-through site header. */
export function Hero({ headliners }: { headliners: Headliner[] }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(() => !prefersStill());
  // Nothing changes while someone is about to press the button.
  const [held, setHeld] = useState(false);
  const [opened, setOpened] = useState(false);
  const touchStart = useRef(0);
  const count = headliners.length;
  const event = headliners[index]?.event;
  if (!event) return null;

  const show = (i: number) => setIndex((i + count) % count);

  return (
    <section
      aria-label="Featured concerts"
      className="relative -mt-16 h-svh min-h-136 overflow-hidden"
      // Shrinks into the banner of the concert page.
      style={{ viewTransitionName: opened ? 'poster' : undefined }}
      onTouchStart={(e) => {
        touchStart.current = e.changedTouches[0]?.clientX ?? 0;
      }}
      onTouchEnd={(e) => {
        const moved = (e.changedTouches[0]?.clientX ?? 0) - touchStart.current;
        if (Math.abs(moved) > SWIPE_PX) show(index + (moved < 0 ? 1 : -1));
      }}
    >
      <ul>
        {headliners.map((headliner, i) => (
          <HeroSlide
            key={headliner.event.id}
            headliner={headliner}
            offset={shortestWay(i - index, count)}
            playing={playing}
            held={held}
          />
        ))}
      </ul>

      {/* From here on, everything stays in place while the concerts slide past behind it. */}
      <button
        type="button"
        aria-label={playing ? 'Pause the slideshow' : 'Play the slideshow'}
        onClick={() => setPlaying(!playing)}
        className="absolute inset-0 grid place-items-center -outline-offset-8!"
      >
        {!playing && (
          <svg
            viewBox="0 0 20 20"
            className="size-18 rounded-full bg-night/60 fill-white p-5"
            aria-hidden="true"
          >
            <path d="M6 3.5v13L16.5 10z" />
          </svg>
        )}
      </button>
      <div className="page pointer-events-none absolute inset-x-0 bottom-18 flex sm:bottom-22">
        <Link
          to={`/events/${event.id}`}
          viewTransition
          onClick={() => setOpened(true)}
          onPointerEnter={(e) => setHeld(e.pointerType === 'mouse')}
          onPointerLeave={() => setHeld(false)}
          onFocus={(e) => setHeld(e.target.matches(':focus-visible'))}
          onBlur={() => setHeld(false)}
          className={`${buttonStyle.primary} pointer-events-auto w-full sm:w-auto lg:min-h-14 lg:px-10 lg:text-lg`}
        >
          Find tickets
        </Link>
      </div>
      <div className="absolute inset-x-0 bottom-3 flex items-center justify-center sm:bottom-5">
        {headliners.map((headliner, i) => (
          <button
            key={headliner.event.id}
            type="button"
            aria-label={`Show ${headliner.event.artist}`}
            aria-current={i === index}
            onClick={() => show(i)}
            className={`group flex h-11 items-center px-1 transition-[width] duration-700 motion-reduce:transition-none sm:px-1.5 ${
              i === index ? 'w-16 sm:w-24' : 'w-6 sm:w-9'
            }`}
          >
            <span className="h-1 w-full overflow-hidden rounded-full bg-white/35 transition-colors group-hover:bg-white/70">
              {i === index && (
                <span
                  className={`block h-full origin-left rounded-full bg-white ${playing ? 'animate-fill' : ''}`}
                  style={{
                    animationDuration: `${SHOW_MS}ms`,
                    animationPlayState: held ? 'paused' : 'running',
                  }}
                  onAnimationEnd={() => show(index + 1)}
                />
              )}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Around a circle: from the first to the last concert is one step back. */
function shortestWay(distance: number, count: number): number {
  const forward = (distance + count) % count;
  return forward > count / 2 ? forward - count : forward;
}
