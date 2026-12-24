import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

const baseInput =
  'w-full rounded-xl border border-[#E4DDF4] bg-white px-3.5 py-2.5 text-sm text-[#1E1B4B] placeholder:text-[#94A3B8] transition-colors focus:border-[#7C3AED] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/15 disabled:bg-[#FAFAFE] disabled:text-[#64748B]';

export function Input({
  label,
  error,
  helper,
  className = '',
  id,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
  helper?: string;
}) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-semibold text-[#1E1B4B]">
          {label}
        </label>
      )}
      <input id={id} className={`${baseInput} ${error ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200' : ''} ${className}`} {...rest} />
      {error ? (
        <p className="text-xs text-rose-600">{error}</p>
      ) : helper ? (
        <p className="text-[11px] text-[#64748B]">{helper}</p>
      ) : null}
    </div>
  );
}

export function Select({
  label,
  error,
  children,
  className = '',
  id,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  error?: string;
}) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-semibold text-[#1E1B4B]">
          {label}
        </label>
      )}
      <select id={id} className={`${baseInput} ${error ? 'border-rose-400' : ''} ${className}`} {...rest}>
        {children}
      </select>
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

export function Textarea({
  label,
  error,
  className = '',
  id,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  error?: string;
}) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-semibold text-[#1E1B4B]">
          {label}
        </label>
      )}
      <textarea id={id} className={`${baseInput} min-h-[80px] ${className}`} {...rest} />
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
