import { useState } from 'react';
import { Users } from 'lucide-react';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  isGroup?: boolean;
  protectedMedia?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-20 w-20 text-xl',
};

const BG_PALETTES = [
  'bg-[#0B6E8A]/15 text-[#0B6E8A] dark:bg-[#22A6C9]/20 dark:text-[#5BD2EE]',
  'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/45 dark:text-cyan-200',
  'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
  'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function pickPalette(name: string): string {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return BG_PALETTES[sum % BG_PALETTES.length];
}

export function Avatar({
  src,
  name,
  size = 'md',
  online = false,
  isGroup = false,
  protectedMedia = false,
  className = '',
}: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const showImg = Boolean(src) && !imgError;

  return (
    <div className={`relative shrink-0 inline-flex ${SIZE_CLASSES[size]} ${className}`}>
      {showImg ? (
        <img
          src={src!}
          alt={name}
          referrerPolicy="no-referrer"
          draggable={!protectedMedia}
          onContextMenu={protectedMedia ? (e) => e.preventDefault() : undefined}
          onError={() => setImgError(true)}
          className={`h-full w-full rounded-full object-cover border border-black/5 dark:border-white/10 ${
            protectedMedia ? 'protected-media' : ''
          }`}
        />
      ) : (
        <div
          className={`flex h-full w-full items-center justify-center rounded-full font-semibold ${
            isGroup
              ? 'bg-[#0B6E8A]/12 text-[#0B6E8A] dark:bg-[#22A6C9]/20 dark:text-[#5BD2EE]'
              : pickPalette(name)
          }`}
        >
          {isGroup ? <Users className="h-[46%] w-[46%]" /> : getInitials(name)}
        </div>
      )}
      {online && (
        <span
          title="Online"
          className="absolute bottom-0 end-0 block h-2.5 w-2.5 rounded-full bg-cyan-500 ring-2 ring-white dark:ring-[#10161E]"
        />
      )}
    </div>
  );
}
