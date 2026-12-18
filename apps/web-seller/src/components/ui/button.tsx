import type { ComponentProps } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-xl font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:ring-3 focus-visible:ring-orange-300',
  {
    variants: {
      variant: {
        default: 'bg-primary text-white hover:bg-slate-700',
        outline: 'border border-primary bg-white hover:bg-slate-50',
        ghost: 'hover:bg-slate-100'
      },
      size: { default: 'min-h-12 px-5 py-2', sm: 'min-h-10 px-3 text-base', icon: 'size-10' }
    },
    defaultVariants: { variant: 'default', size: 'default' }
  }
);

export function Button({ className, variant, size, asChild = false, type = 'button', ...props }:
  ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button';
  return <Comp data-slot="button" type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
