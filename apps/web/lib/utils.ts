/**
 * shadcn/ui utility for merging Tailwind class names.
 *
 * Combines clsx (conditional classes) with tailwind-merge (conflict resolution).
 */
import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
