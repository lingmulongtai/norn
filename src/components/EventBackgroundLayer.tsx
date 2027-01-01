import { refreshGlass } from '@glass-hq/liquid-glass';
import { useEffect } from 'react';
import { getCoverPreset, isPhotoCover, resolveRenderableCoverUrl } from '../lib/covers';
import { useTheme } from '../lib/theme';

interface EventBackgroundLayerProps {
  coverImage: string | null | undefined;
}

/**
 * Full-bleed crisp event background layer.
 * Intentionally unblurred across the page so photos remain vivid and Liquid Glass controls
 * refract the live imagery behind them; only a gentle top-header gradient scrim guarantees
 * crisp header readability.
 */
export function EventBackgroundLayer({ coverImage }: EventBackgroundLayerProps) {
  const { resolved } = useTheme();
  const preset = getCoverPreset(coverImage);
  const photo = isPhotoCover(coverImage);
  const active = Boolean(preset || photo);
  const renderSrc = photo ? resolveRenderableCoverUrl(coverImage) : '';

  useEffect(() => {
    document.documentElement.dataset.hasCover = active ? '1' : '0';
    const raf = requestAnimationFrame(() => refreshGlass());
    return () => {
      cancelAnimationFrame(raf);
      document.documentElement.dataset.hasCover = '0';
    };
  }, [active, coverImage, resolved]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {photo && renderSrc ? (
        <img
          src={renderSrc}
          alt=""
          crossOrigin="anonymous"
          onLoad={() => refreshGlass()}
          className="h-full w-full object-cover object-center"
        />
      ) : preset ? (
        <div
          className="h-full w-full"
          style={{ background: preset.cssBackground }}
        />
      ) : null}

      {/* Subtle atmospheric veil (keeps photo crisp while ensuring dark mode never blinds) */}
      <div
        className="absolute inset-0 transition-colors duration-300"
        style={{
          background:
            resolved === 'dark'
              ? 'rgba(12, 13, 18, 0.36)'
              : 'rgba(249, 251, 248, 0.14)',
        }}
      />

      {/* Top-only gradient blur & legibility veil right behind the sticky header */}
      <div
        className="absolute inset-x-0 top-0 h-[132px]"
        style={{
          background:
            resolved === 'dark'
              ? 'linear-gradient(180deg, rgba(14, 15, 20, 0.72) 0%, rgba(14, 15, 20, 0.32) 55%, rgba(14, 15, 20, 0) 100%)'
              : 'linear-gradient(180deg, rgba(249, 251, 248, 0.74) 0%, rgba(249, 251, 248, 0.34) 55%, rgba(249, 251, 248, 0) 100%)',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          maskImage: 'linear-gradient(180deg, black 0%, black 42%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(180deg, black 0%, black 42%, transparent 100%)',
        }}
      />
    </div>
  );
}
