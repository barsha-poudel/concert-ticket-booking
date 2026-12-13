import type { ButtonHTMLAttributes } from 'react';

const STYLES = {
  primary:
    'bg-cobalt text-white hover:bg-cobalt-deep disabled:bg-rule disabled:text-mute disabled:hover:bg-rule',
  quiet: 'text-cobalt underline underline-offset-4 hover:text-cobalt-deep disabled:text-mute',
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof STYLES;
}

export function Button({ variant = 'primary', className = '', ...props }: Props) {
  const padding = variant === 'primary' ? 'px-6' : '';
  return (
    <button
      type="button"
      className={`min-h-12 rounded-lg font-semibold transition-colors ${padding} ${STYLES[variant]} ${className}`}
      {...props}
    />
  );
}
