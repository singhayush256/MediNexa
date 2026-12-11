'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';
import { MediNexaLogo } from '@/components/brand/MediNexaLogo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

const NAV_LINKS = [
  { href: '/platform', label: 'Platform' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/security', label: 'Security & Trust' },
  { href: '/faq', label: 'FAQ' },
  { href: '/contact', label: 'Contact' },
];

export function PublicHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <MediNexaLogo size="sm" subtitle="Connected Hospital OS" href="/" />

        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-600 dark:text-slate-300">
          {NAV_LINKS.map((item) => (
            <Link key={item.href} href={item.href} className="hover:text-blue-600 dark:hover:text-blue-400 transition">
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href="/login"
            className="hidden sm:inline-flex px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900 transition"
          >
            Log In
          </Link>
          <Link
            href="/request-demo"
            className="hidden sm:inline-flex px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition shadow-xs"
          >
            Book a Demo
          </Link>
          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
            className="md:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-4 space-y-3">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className="block py-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              {item.label}
            </Link>
          ))}
          <div className="pt-2 flex gap-2">
            <Link href="/login" onClick={() => setMobileOpen(false)} className="flex-1 text-center py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold">
              Log In
            </Link>
            <Link href="/request-demo" onClick={() => setMobileOpen(false)} className="flex-1 text-center py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">
              Book a Demo
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-2 md:grid-cols-4 gap-8 text-xs">
        <div className="col-span-2 md:col-span-1 space-y-3">
          <MediNexaLogo size="sm" subtitle="Connected Hospital OS" href="/" />
          <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
            Connected Hospital Operating System for clinics and small-to-medium hospitals.
          </p>
        </div>
        <div className="space-y-2">
          <div className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">Platform</div>
          <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
            <li><Link href="/platform" className="hover:text-blue-600">Platform Overview</Link></li>
            <li><Link href="/pricing" className="hover:text-blue-600">Pricing & Plans</Link></li>
            <li><Link href="/request-demo" className="hover:text-blue-600">Book a Demo</Link></li>
            <li><Link href="/status" className="hover:text-blue-600">Service Status</Link></li>
          </ul>
        </div>
        <div className="space-y-2">
          <div className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">Trust & Company</div>
          <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
            <li><Link href="/security" className="hover:text-blue-600">Security & Trust Center</Link></li>
            <li><Link href="/about" className="hover:text-blue-600">About MediNexa</Link></li>
            <li><Link href="/faq" className="hover:text-blue-600">FAQ & Help Center</Link></li>
            <li><Link href="/contact" className="hover:text-blue-600">Contact Support</Link></li>
          </ul>
        </div>
        <div className="space-y-2">
          <div className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">Portals & Legal</div>
          <ul className="space-y-1.5 text-slate-600 dark:text-slate-400">
            <li><Link href="/patient" className="hover:text-blue-600">Patient Portal</Link></li>
            <li><Link href="/hospital" className="hover:text-blue-600">Hospital Portal</Link></li>
            <li><Link href="/privacy" className="hover:text-blue-600">Privacy Policy</Link></li>
            <li><Link href="/terms" className="hover:text-blue-600">Terms of Service</Link></li>
          </ul>
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 pt-6 border-t border-slate-100 dark:border-slate-900 flex flex-col sm:flex-row justify-between gap-2 text-[11px] text-slate-500">
        <span>© {new Date().getFullYear()} MediNexa. All rights reserved.</span>
        <span>Built for clinics and small-to-medium hospitals.</span>
      </div>
    </footer>
  );
}
