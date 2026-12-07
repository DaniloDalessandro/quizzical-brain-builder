'use client';

import { useEffect } from 'react';

/**
 * Forces light theme on public pages (landing, login, register, etc.).
 * Removes 'dark' class and adds 'light' class to <html> while mounted.
 * Restores the original class when navigating to authenticated pages.
 */
export function ForceLightTheme() {
  useEffect(() => {
    const html = document.documentElement;
    const original = html.getAttribute('class') ?? '';
    html.classList.remove('dark');
    html.classList.add('light');
    return () => {
      html.setAttribute('class', original);
    };
  }, []);
  return null;
}
