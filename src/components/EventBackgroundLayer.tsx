import { refreshGlass } from '@glass-hq/liquid-glass';
import { useEffect } from 'react';
import { getCoverPreset, isPhotoCover, resolveRenderableCoverUrl } from '../lib/covers';
import { useTheme } from '../lib/theme';

interface EventBackgroundLayerProps {
  coverImage: string | null | undefined;
}

/**
 * Full-bleed crisp event background layer.
 * Keeps the photograph raw and unwashed across the viewport (no full-screen milky veil),
 * with only a smooth extended top header gradient + progressive blur so the unboxed brand
 * title and header controls stay crisp over any dark or bright photo.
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

      {/* Top-only smooth extended gradient scrim for crisp unboxed header readability */}
      <div
        className="absolute inset-x-0 top-0 h-[220px] transition-colors duration-300"
        style={{
          background:
            resolved === 'dark'
              ? 'linear-gradient(180deg, rgba(14, 15, 20, 0.88) 0%, rgba(14, 15, 20, 0.64) 36%, rgba(14, 15, 20, 0.24) 70%, rgba(14, 15, 20, 0) 100%)'
              : 'linear-gradient(180deg, rgba(249, 251, 248, 0.9) 0%, rgba(249, 251, 248, 0.68) 36%, rgba(249, 251, 248, 0.26) 70%, rgba(249, 251, 248, 0) 100%)',
        }}
      />

      {/* Top-only masked progressive blur right behind the header */}
      <div
        className="absolute inset-x-0 top-0 h-[144px]"
        style={{
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          maskImage: 'linear-gradient(180deg, black 0%, black 38%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(180deg, black 0%, black 38%, transparent 100%)',
        }}
      />
    </div>
  );
}
