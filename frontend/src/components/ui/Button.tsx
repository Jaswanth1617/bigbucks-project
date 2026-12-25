import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

const variantClasses: Record<Variant, string> = {
  primary:
    'bg-[#0D3B2E] text-white hover:bg-[#092B21] active:scale-[0.99] shadow-sm shadow-[#0D3B2E]/20 border border-transparent',
  secondary:
    'bg-[#E0F5EC] text-[#0D3B2E] hover:bg-[#CDEEDF] active:scale-[0.99] border border-[#BCE5D3]',
  outline:
    'bg-white text-[#0C211B] hover:bg-[#F4F7F5] active:scale-[0.99] border border-[#D1DFD8]',
  ghost:
    'bg-transparent text-[#475569] hover:bg-[#E0F5EC] hover:text-[#0D3B2E] border border-transparent',
  danger:
    'bg-rose-600 text-white hover:bg-rose-700 active:scale-[0.99] border border-transparent shadow-sm shadow-rose-600/15',
};

const sizeClasses: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-10 px-4 text-sm rounded-xl gap-2',
  lg: 'h-12 px-5 text-sm rounded-xl gap-2.5 font-semibold',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex cursor-pointer items-center justify-center font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D3B2E]/40 disabled:cursor-not-allowed disabled:opacity-55 ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}
