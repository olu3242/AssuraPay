'use client';
import { BusinessIcon } from './business-icon';
import { useEffect, useRef, useState, type ReactNode } from 'react';
export function ProductCarousel({
  label,
  children,
  autoplay = false,
}: {
  label: string;
  children: ReactNode[];
  autoplay?: boolean;
}) {
  const [index, setIndex] = useState(0),
    [userPaused, setUserPaused] = useState(false),
    [hovered, setHovered] = useState(false),
    [focused, setFocused] = useState(false),
    [reducedMotion, setReducedMotion] = useState(false);
  const paused = userPaused || hovered || focused || reducedMotion;
  const activeIndex = Math.min(index, Math.max(0, children.length - 1));
  const start = useRef<number | undefined>(undefined);
  const move = (value: number) =>
    setIndex((value + children.length) % children.length);
  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (
      !autoplay ||
      paused ||
      children.length < 2 ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const timer = setInterval(
      () => setIndex((current) => (current + 1) % children.length),
      7000,
    );
    return () => clearInterval(timer);
  }, [autoplay, paused, children.length]);
  if (children.length === 0) return null;
  return (
    <section
      className="product-carousel"
      aria-roledescription="carousel"
      aria-label={label}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setFocused(false);
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          move(index + 1);
        }
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          move(index - 1);
        }
        if (event.key === 'Home') {
          event.preventDefault();
          move(0);
        }
        if (event.key === 'End') {
          event.preventDefault();
          move(children.length - 1);
        }
      }}
      tabIndex={0}
      onTouchStart={(event) => {
        start.current = event.touches[0]?.clientX;
      }}
      onTouchEnd={(event) => {
        const end = event.changedTouches[0]?.clientX;
        if (
          start.current !== undefined &&
          end !== undefined &&
          Math.abs(end - start.current) > 45
        )
          move(index + (end < start.current ? 1 : -1));
      }}
    >
      <div
        className="product-carousel__slide"
        aria-live={autoplay && !paused ? 'off' : 'polite'}
        aria-atomic="true"
        role="group"
        aria-roledescription="slide"
        aria-label={`${activeIndex + 1} of ${children.length}`}
      >
        {children[activeIndex]}
      </div>
      <div className="product-carousel__controls">
        <button
          type="button"
          onClick={() => move(index - 1)}
          aria-label={`Previous ${label}`}
        >
          <BusinessIcon name="chevron-left" size="sm" />
        </button>
        <span>
          {activeIndex + 1} / {children.length}
        </span>
        {children.map((_, position) => (
          <button
            key={position}
            type="button"
            onClick={() => move(position)}
            aria-label={`Show ${label} ${position + 1}`}
            aria-current={position === activeIndex ? 'true' : undefined}
          >
            <span className="carousel-dot" />
          </button>
        ))}
        <button
          type="button"
          onClick={() => move(index + 1)}
          aria-label={`Next ${label}`}
        >
          <BusinessIcon name="chevron-right" size="sm" />
        </button>
        {autoplay ? (
          <button
            type="button"
            onClick={() => setUserPaused((value) => !value)}
            aria-pressed={userPaused}
          >
            <BusinessIcon name={userPaused ? 'play' : 'pause'} size="sm" />{' '}
            {userPaused ? 'Play' : 'Pause'}
          </button>
        ) : null}
      </div>
    </section>
  );
}
