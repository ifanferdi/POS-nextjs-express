import { auth } from '@/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { UserDetail, UserRelation } from '@/domain';
import { getUserById } from '@/features/users/api';
import { ApiRequestError } from '@/lib/api-server';
import { formatDate, formatDateTime } from '@/lib/helper';
import { hasPermission, PERMISSION } from '@/lib/permission';
import _ from 'lodash';
import { ArrowLeftIcon } from 'lucide-react';
import Link from 'next/link';
import { forbidden, notFound } from 'next/navigation';

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!hasPermission(session?.user.permissions, [PERMISSION.SHOW_USER])) forbidden();

  const { id } = await params;
  const userId = Number(id);
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(userId) || userId < 1) notFound();

  const user = await getUserById<UserDetail>(userId, [
    UserRelation.PROFILE,
    UserRelation.ROLE,
  ]).catch((error: unknown) => {
    if (error instanceof ApiRequestError && error.status === 404) notFound();
    throw error;
  });
  if (!user) notFound();

  const initials = user.profile.fullName
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const infoItems = [
    { label: 'Username', value: user.username },
    { label: 'Role', value: user.role.name },
    { label: 'Gender', value: _.capitalize(user.profile.gender) },
    { label: 'Place of Birth', value: user.profile.placeOfBirth },
    { label: 'Date of Birth', value: formatDate(user.profile.dateOfBirth) },
    { label: 'Age', value: `${user.profile.age} years` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="outline" size="icon-sm" className="border-input" asChild>
          <Link href="/users" aria-label="Back to Users">
            <ArrowLeftIcon />
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">User Detail</h1>
      </div>
      <Card className="border border-border ring-0">
        <CardHeader>
          <div className="flex items-center gap-4">
            <div className="flex size-16 items-center justify-center rounded-full bg-primary/10 text-primary">
              <span className="text-xl font-semibold">{initials}</span>
            </div>
            <div>
              <h2 className="text-xl font-semibold tracking-tight">{user.profile.fullName}</h2>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-sm text-muted-foreground">@{user.username}</span>
                {user.isActive ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
                    <span className="size-1.5 rounded-full bg-success" />
                    Active
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
                    <span className="size-1.5 rounded-full bg-destructive" />
                    Inactive
                  </span>
                )}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2">
            {infoItems.map((item) => (
              <div key={item.label} className="space-y-0.5 rounded-lg border border-border bg-background px-4 py-3">
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {item.label}
                </dt>
                <dd className="text-sm">{item.value}</dd>
              </div>
            ))}
          </dl>
          <Separator />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Created at {formatDateTime(user.createdAt)}</span>
            <span>Updated at {formatDateTime(user.updatedAt)}</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
