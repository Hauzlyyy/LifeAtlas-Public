import { Slot } from 'radix-ui';
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { ButtonHTMLAttributes } from 'react';

export function cn(...values: ClassValue[]) { return twMerge(clsx(values)); }

const button = cva('button', {
  variants: { variant: { primary: 'button-primary', secondary: 'button-secondary',
    ghost: 'button-ghost', danger: 'button-danger', icon: 'button-icon' } },
  defaultVariants: { variant: 'primary' },
});

export function Button({ asChild, variant, className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof button> & { asChild?: boolean }) {
  const Element = asChild ? Slot.Root : 'button';
  return <Element className={cn(button({ variant }), className)} {...props} />;
}
