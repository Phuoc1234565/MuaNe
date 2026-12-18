import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)); }

export function slugify(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export const statuses = { active: 'Đang bán', draft: 'Bản nháp', hidden: 'Đã ẩn', banned: 'Bị khóa' };
export const price = (vnd: string) => new Intl.NumberFormat('vi-VN').format(BigInt(vnd)) + 'đ';
