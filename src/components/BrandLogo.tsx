interface BrandLogoProps {
  logoUrl?: string;
  storeName?: string;
  size?: 'sm' | 'md' | 'lg';
  theme?: 'light' | 'dark';
  className?: string;
}

export function BrandMark({
  logoUrl,
  className = 'w-9 h-9',
}: {
  logoUrl?: string;
  className?: string;
}) {
  if (logoUrl && logoUrl.trim()) {
    return <img src={logoUrl} alt="Logo" className={`${className} w-auto object-contain`} />;
  }

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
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
      lg: 'h-16',
    };
    return (
      <img
        src={logoUrl}
        alt={storeName}
        className={`${imgHeights[size]} w-auto object-contain ${className}`}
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
