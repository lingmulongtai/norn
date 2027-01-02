import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

export type InkButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type InkButtonSize = 'xs' | 'sm' | 'md' | 'lg';

interface BaseProps {
  variant?: InkButtonVariant;
  size?: InkButtonSize;
  round?: boolean;
  children: ReactNode;
  className?: string;
}

type ButtonProps = BaseProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'className'> & {
    href?: undefined;
  };

type AnchorProps = BaseProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children' | 'className'> & {
    href: string;
  };

export type InkButtonProps = ButtonProps | AnchorProps;

const VARIANT_CLASS: Record<InkButtonVariant, string> = {
  primary: 'ink-btn-primary',
  secondary: 'ink-btn-secondary',
  ghost: 'ink-btn-ghost',
  danger: 'ink-btn-danger',
};

const SIZE_CLASS: Record<InkButtonSize, string> = {
  xs: 'h-[28px] px-2.5 text-[12px] gap-1',
  sm: 'h-[32px] px-3 text-[12.5px] gap-1.5',
  md: 'h-[36px] px-3.5 text-[13px] gap-1.5',
  lg: 'h-[42px] px-5 text-[14px] gap-2',
};

const ROUND_SIZE_CLASS: Record<InkButtonSize, string> = {
  xs: 'h-[28px] w-[28px] p-0',
  sm: 'h-[32px] w-[32px] p-0',
  md: 'h-[36px] w-[36px] p-0',
  lg: 'h-[40px] w-[40px] p-0',
};

export function InkButton(props: InkButtonProps) {
  const {
    variant = 'secondary',
    size = 'sm',
    round = false,
    children,
    className = '',
    ...rest
  } = props;

  const classes = `ink-btn focus-ring inline-flex shrink-0 cursor-pointer select-none items-center justify-center rounded-full font-medium whitespace-nowrap transition-[transform,background-color,color,border-color,opacity,box-shadow] duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 ${
    VARIANT_CLASS[variant]
  } ${round ? ROUND_SIZE_CLASS[size] : SIZE_CLASS[size]} ${className}`;

  if ('href' in props && typeof props.href === 'string') {
    const anchorProps = rest as Omit<
      AnchorHTMLAttributes<HTMLAnchorElement>,
      'children' | 'className'
    >;
    return (
      <a className={`${classes} no-underline`} {...anchorProps}>
        {children}
      </a>
    );
  }

  const buttonProps = rest as Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    'children' | 'className'
  >;
  return (
    <button type={buttonProps.type ?? 'button'} className={classes} {...buttonProps}>
      {children}
    </button>
  );
}
