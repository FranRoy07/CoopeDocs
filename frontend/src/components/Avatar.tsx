interface AvatarProps {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? 'U';
  const second = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? '' : (parts[0]?.[1] ?? '');
  return (first + second).toUpperCase();
}

export default function Avatar({ name, src, size = 36, className = '' }: AvatarProps) {
  const label = name || 'Usuario';
  const style = { width: size, height: size };
  if (src) {
    return <img src={src} alt={`Avatar de ${label}`} className={`rounded-xl border border-[var(--app-border)] object-cover ${className}`} style={style} />;
  }
  return (
    <div
      aria-label={`Avatar de ${label}`}
      className={`grid place-items-center rounded-xl border border-[var(--app-border)] font-bold ${className}`}
      style={{ ...style, backgroundColor: 'color-mix(in srgb, var(--app-accent) 45%, #0b1220)', color: '#ffffff' }}
    >
      <span style={{ fontSize: Math.max(11, Math.round(size * 0.38)) }}>{getInitials(label)}</span>
    </div>
  );
}

export function BrandMark({ size = 40, className = '' }: { size?: number; className?: string }) {
  return (
    <img
      src="/logo.svg"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className={`rounded-xl ${className}`}
      style={{ width: size, height: size }}
      draggable={false}
    />
  );
}
