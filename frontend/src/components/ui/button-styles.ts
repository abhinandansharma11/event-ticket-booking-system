const VARIANTS = {
  primary: 'bg-accent text-white hover:bg-accent-strong disabled:bg-accent/70',
  secondary: 'border border-line-strong bg-surface text-ink hover:bg-paper-deep',
  ghost: 'text-ink hover:bg-paper-deep',
} as const;

const SIZES = {
  md: 'h-11 px-5 text-base',
  sm: 'h-9 px-2.5 text-sm sm:px-3.5',
} as const;

export interface ButtonStyleOptions {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
}

/** Shared button styles for actions and links. */
export function buttonClasses({ variant = 'primary', size = 'md' }: ButtonStyleOptions = {}) {
  return `inline-flex items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed ${VARIANTS[variant]} ${SIZES[size]}`;
}
