import { refreshGlass } from '@glass-hq/liquid-glass';
import { useEffect } from 'react';
import { getCoverPreset, isPhotoCover, resolveRenderableCoverUrl } from '../lib/covers';
import { useTheme } from '../lib/theme';

interface EventBackgroundLayerProps {
  coverImage: string | null | undefined;
}

/**
 * Full-bleed raw event background layer.
 * Renders the photograph untouched (zero milky veil / zero full-page blur) so colors and
 * contrast stay vivid; only a pure transparent top-edge progressive blur softens scrolled
 * content behind the sticky header.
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

      {/* Top-only pure progressive blur right behind the sticky header (no white/milky wash) */}
      <div
        className="absolute inset-x-0 top-0 h-[96px]"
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
