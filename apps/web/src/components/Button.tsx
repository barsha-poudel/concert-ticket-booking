import type { ButtonHTMLAttributes } from 'react';

export const buttonStyle = {
  primary:
    'inline-flex min-h-12 items-center justify-center rounded-full bg-brand px-6 font-bold text-white transition-colors hover:bg-brand-dark disabled:bg-rule disabled:text-mute',
  quiet:
    'inline-flex min-h-11 items-center justify-center rounded-full border border-rule bg-white px-5 font-semibold text-ink transition-colors hover:border-ink disabled:text-mute disabled:hover:border-rule',
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof buttonStyle;
}

export function Button({ variant = 'primary', className = '', ...props }: Props) {
  return <button type="button" className={`${buttonStyle[variant]} ${className}`} {...props} />;
}
