'use client';

import { ThemeToggle } from '@/components/theme-toggle';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { logoutAction } from '@/features/auth/action';
import { LogOut, ShoppingCart, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useTransition } from 'react';

export function TopBar({ isPosPage, username }: { isPosPage: boolean; username?: string }) {
  const [isPending, startTransition] = useTransition();
  const initials = username ? username.slice(0, 2).toUpperCase() : 'AD';
  username = username ?? 'Admin';

  const handleLogout = () => startTransition(async () => await logoutAction());

  return (
    <div className="ml-auto flex items-center h-12 py-1">
      {!isPosPage && (
        <Button
          asChild
          variant="default"
          size="sm"
          className="mr-3 h-10 gap-2 max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
        >
          <Link href="/pos" aria-label="POS">
            <ShoppingCart className="size-4" />
            <span className="hidden sm:inline">POS</span>
          </Link>
        </Button>
      )}
      <ThemeToggle />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Account menu for ${username}`}
            className="h-full gap-2 max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          >
            <Avatar size="sm">
              <AvatarFallback className="bg-primary/10 text-primary">{initials}</AvatarFallback>
            </Avatar>
            <span className="hidden text-sm font-medium sm:inline">{username}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuLabel>
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{username}</span>
              <span className="text-xs font-normal text-muted-foreground">Signed in</span>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild className="cursor-pointer">
            <Link href="/account">
              <UserRound />
              <span>My Account</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={handleLogout}
            disabled={isPending}
            className="cursor-pointer"
          >
            <LogOut />
            <span>Logout</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
