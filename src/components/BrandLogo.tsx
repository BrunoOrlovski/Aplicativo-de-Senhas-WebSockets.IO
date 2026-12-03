import { useState } from 'react';

interface BrandLogoProps {
  logoUrl?: string;
  storeName?: string;
  size?: 'sm' | 'md' | 'lg';
  theme?: 'light' | 'dark';
  className?: string;
}

/** Variante para fundo escuro: "arquivo.svg" -> "arquivo-dark.svg" (se existir). */
function darkVariant(url: string): string {
  return url.replace(/(\.[a-z0-9]+)(\?.*)?$/i, '-dark$1');
}

/** Imagem do logo; em tema escuro usa a variante -dark e, se não existir, uma placa branca. */
function LogoImage({
  logoUrl,
  alt,
  heightClass,
  theme,
  className = '',
}: {
  logoUrl: string;
  alt: string;
  heightClass: string;
  theme: 'light' | 'dark';
  className?: string;
}) {
  const [darkFailed, setDarkFailed] = useState(false);
  const useDark = theme === 'dark' && !darkFailed;
  const img = (
    <img
      src={useDark ? darkVariant(logoUrl) : logoUrl}
      alt={alt}
      onError={() => {
        if (useDark) setDarkFailed(true);
      }}
      className={`${heightClass} w-auto max-w-full max-h-full object-contain ${className}`}
    />
  );
  if (theme === 'dark' && darkFailed) {
    return (
      <span className="inline-flex items-center bg-white rounded-xl px-2.5 py-1 max-w-full">
        {img}
      </span>
    );
  }
  return img;
}

/** Logo compacto para cabeçalhos escuros. */
export function BrandMark({
  logoUrl,
  className = 'h-9',
}: {
  logoUrl?: string;
  className?: string;
}) {
  if (logoUrl && logoUrl.trim()) {
    return (
      <LogoImage logoUrl={logoUrl} alt="Logo" heightClass={className} theme="dark" />
    );
  }

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} w-auto`}
    >
      <rect width="48" height="48" rx="12" fill="#1868c7" />
      <path
        d="M15 25L21 31L33 17"
        stroke="#ffffff"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BrandLogo({
  logoUrl,
  storeName = 'Central de Atendimento',
  size = 'md',
  theme = 'light',
  className = '',
}: BrandLogoProps) {
  if (logoUrl && logoUrl.trim()) {
    const imgHeights = {
      sm: 'h-8',
      md: 'h-11',
      lg: 'h-14',
    };
    return (
      <LogoImage
        logoUrl={logoUrl}
        alt={storeName}
        heightClass={imgHeights[size]}
        theme={theme}
        className={className}
      />
    );
  }

  const iconSizes = {
    sm: 'w-8 h-8',
    md: 'w-10 h-10',
    lg: 'w-12 h-12',
  };

  const wordSizes = {
    sm: 'text-base',
    md: 'text-xl',
    lg: 'text-2xl',
  };

  const mainTextColor = theme === 'dark' ? 'text-white' : 'text-slate-900';
  const subTextColor = theme === 'dark' ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <BrandMark className={`${iconSizes[size]} shrink-0`} />
      <div className="leading-tight text-left">
        <div className={`${wordSizes[size]} font-extrabold tracking-tight ${mainTextColor}`}>
          {storeName}
        </div>
        <div className={`text-[9px] tracking-[0.22em] font-bold uppercase ${subTextColor}`}>
          ATENDIMENTO DIGITAL
        </div>
      </div>
    </div>
  );
}
