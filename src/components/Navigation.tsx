import { Heart, Home, Images, Mail, MessageCircle, UserRound, type LucideIcon } from 'lucide-react';
import { NavLink } from 'react-router';
import { APP_NAME } from '@/config';
import { Logo } from './ui';

const ITEMS: [to: string, label: string, icon: LucideIcon][] = [
  ['/', 'Home', Home],
  ['/chat', 'Chat', MessageCircle],
  ['/memories', 'Memories', Images],
  ['/notes', 'Love Notes', Mail],
  ['/profile', 'Profile', UserRound],
];

const Badge = ({ n }: { n: number }) =>
  n > 0 ? (
    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-strong px-1.5 text-xs font-bold text-on-strong">
      <span className="sr-only">unread messages: </span>{n > 99 ? '99+' : n}
    </span>
  ) : null;

export const BottomNavigation = ({ unread }: { unread: number }) => (
  <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
    {ITEMS.map(([to, label, Icon]) => (
      <NavLink key={to} to={to} end={to === '/'} className="relative flex min-h-16 flex-col items-center justify-center gap-1 text-[0.7rem] font-semibold text-muted aria-[current=page]:text-strong">
        <Icon aria-hidden size={22} />
        {label}
        {to === '/chat' && <span className="absolute left-1/2 top-1.5 ml-1.5"><Badge n={unread} /></span>}
      </NavLink>
    ))}
  </nav>
);

export const Sidebar = ({ unread }: { unread: number }) => (
  <nav aria-label="Main" className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-1 border-r border-line bg-surface p-4 md:flex">
    <div className="mb-6 flex items-center gap-3 px-2 pt-2">
      <Logo className="size-10" />
      <span className="font-display text-lg font-semibold leading-tight">{APP_NAME}</span>
    </div>
    {ITEMS.map(([to, label, Icon]) => (
      <NavLink key={to} to={to} end={to === '/'} className="flex min-h-12 items-center gap-3 rounded-2xl px-4 font-semibold text-muted transition-colors hover:text-text aria-[current=page]:bg-blush aria-[current=page]:text-strong">
        <Icon aria-hidden size={20} />
        <span className="flex-1">{label}</span>
        {to === '/chat' && <Badge n={unread} />}
      </NavLink>
    ))}
    <p className="mt-auto flex items-center gap-2 px-4 pb-2 text-sm text-muted">Made for two <Heart aria-hidden size={14} className="fill-primary text-primary" /></p>
  </nav>
);
