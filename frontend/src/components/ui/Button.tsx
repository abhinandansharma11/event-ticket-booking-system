import type { ButtonHTMLAttributes } from 'react';
import { buttonClasses, type ButtonStyleOptions } from './button-styles';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonStyleOptions {}

export function Button({ variant, size, className = '', type = 'button', ...props }: ButtonProps) {
  return (
    <button type={type} className={`${buttonClasses({ variant, size })} ${className}`} {...props} />
  );
}
