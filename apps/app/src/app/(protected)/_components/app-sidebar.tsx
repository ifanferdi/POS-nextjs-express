'use client';

import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from '@/components/ui/sidebar';
import { app, icons } from '@/config/config';
import { Permission } from '@/domain';
import { getInitials } from '@/lib/helper';
import { hasPermission, PERMISSION } from '@/lib/permission';
import { Store } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const navItems = [
  {
    title: 'Dashboard',
    href: '/dashboard',
    icon: icons.dashboard,
  },
  {
    title: 'Categories',
    href: '/categories',
    icon: icons.category,
    permission: [PERMISSION.SHOW_CATEGORY],
  },
  {
    title: 'Products',
    href: '/products',
    icon: icons.product,
    permission: [PERMISSION.SHOW_PRODUCT],
  },
  {
    title: 'Discounts',
    href: '/product-discount-cycles',
    icon: icons.discount,
    permission: [PERMISSION.SHOW_PRODUCT_DISCOUNT_CYCLE],
  },
  {
    title: 'Orders',
    href: '/orders',
    icon: icons.order,
    permission: [PERMISSION.SHOW_ORDER],
  },
  {
    title: 'Users',
    href: '/users',
    icon: icons.user,
    permission: [PERMISSION.SHOW_USER],
  },
];

interface AppSidebarProps {
  username?: string;
  roleName?: string;
  permissions?: Permission[];
}

export function AppSidebar({ username, roleName, permissions }: AppSidebarProps) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const initials = username ? getInitials(username) : '';
  const displayName = username ?? 'My Account';
  const closeMobileSidebar = () => setOpenMobile(false);

  const visibleItems = navItems.filter(
    (item) => !item.permission || hasPermission(permissions, item.permission),
  );

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/dashboard" onNavigate={closeMobileSidebar}>
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Store className="size-4" />
                </div>
                <div className="flex flex-col gap-0.5 leading-none">
                  <span className="font-semibold tracking-tight" suppressHydrationWarning>
                    {app.name}
                  </span>
                  <span className="text-[13px] text-muted-foreground">Admin Panel</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarSeparator />

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="px-0 text-[13px]">Management</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {visibleItems.map((item) => {
                const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive}
                      tooltip={item.title}
                      className="h-11 px-4"
                    >
                      <Link
                        href={item.href}
                        aria-current={isActive ? 'page' : undefined}
                        onNavigate={closeMobileSidebar}
                      >
                        <item.icon className={isActive ? 'text-primary' : ''} />
                        <span className={isActive ? 'font-bold' : ''} >{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="p-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              asChild
              size="lg"
              tooltip={displayName}
              className="data-[state=collapsed]:justify-center"
            >
              <Link href="/account" aria-label="My Account" onNavigate={closeMobileSidebar}>
                <Avatar size="sm">
                  <AvatarFallback className="bg-primary/10 text-xs font-medium text-primary">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div className="flex flex-1 flex-col gap-0.5 leading-none group-data-[collapsible=icon]:hidden">
                  <span className="text-sm font-medium">{displayName}</span>
                  {roleName && (
                    <span className="text-[13px] text-muted-foreground">{roleName}</span>
                  )}
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
