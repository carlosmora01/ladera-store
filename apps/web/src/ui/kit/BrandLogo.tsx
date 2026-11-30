interface Props {
  brand: 'VISA' | 'MASTERCARD';
  /** "light" para dibujar sobre la tarjeta oscura. */
  tone?: 'color' | 'light';
  className?: string;
}

export function BrandLogo({ brand, tone = 'color', className }: Props) {
  if (brand === 'MASTERCARD') {
    return (
      <svg className={className} viewBox="0 0 38 24" role="img" aria-label="Mastercard">
        <circle cx="15" cy="12" r="9" fill="#eb001b" />
        <circle cx="23" cy="12" r="9" fill="#f79e1b" />
        <path d="M19 3.94a9 9 0 0 1 0 16.12a9 9 0 0 1 0-16.12z" fill="#ff5f00" />
      </svg>
    );
  }
  return (
    <svg className={className} viewBox="0 0 38 24" role="img" aria-label="Visa">
      <text
        x="19"
        y="17.5"
        textAnchor="middle"
        fontSize="15"
        fontWeight="800"
        fontStyle="italic"
        letterSpacing="0.5"
        fontFamily="Arial, Helvetica, sans-serif"
        fill={tone === 'light' ? '#ffffff' : '#1a1f71'}
      >
        VISA
      </text>
    </svg>
  );
}
