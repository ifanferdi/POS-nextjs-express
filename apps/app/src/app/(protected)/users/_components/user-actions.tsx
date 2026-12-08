'use client';

import { UserFormDialog } from '@/app/(protected)/users/_components/user-form-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Role, UserList } from '@/domain';
import { deleteUserAction } from '@/features/users/action';
import { EyeIcon, PencilIcon, TrashIcon } from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';

type RoleOption = Pick<Role, 'id' | 'name'>;

interface UserActionsProps {
  user: UserList;
  roles: RoleOption[];
  canManage: boolean;
}

export function UserActions(props: UserActionsProps) {
  const { user, roles, canManage } = props;
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    startTransition(async () => {
      const result = await deleteUserAction(user.id);
      if (!result.success) {
        toast.error(result.error ?? 'Failed to delete user.');
        return;
      }
      toast.success('User deleted successfully.');
      setDeleteOpen(false);
    });
  }

  return (
    <>
      <div className="inline-flex items-center justify-end gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          asChild
          aria-label={`View user ${user.username}`}
          title="View"
          className="text-muted-foreground hover:bg-info/10 hover:text-info active:scale-90 max-md:size-11 pointer-coarse:size-11"
        >
          <Link href={`/users/${user.id}`}>
            <EyeIcon />
          </Link>
        </Button>
        {canManage && (
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Edit user ${user.username}`}
              title="Edit"
              onClick={() => setEditOpen(true)}
              className="text-muted-foreground hover:bg-info/10 hover:text-info active:scale-90 max-md:size-11 pointer-coarse:size-11"
            >
              <PencilIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete user ${user.username}`}
              title="Delete"
              onClick={() => setDeleteOpen(true)}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive active:scale-90 max-md:size-11 pointer-coarse:size-11"
            >
              <TrashIcon />
            </Button>
          </>
        )}
      </div>

      {canManage && (
        <>
          <UserFormDialog
            mode="edit"
            user={user}
            roles={roles}
            editOpen={editOpen}
            onOpenChange={setEditOpen}
          />

          <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete User</DialogTitle>
              </DialogHeader>
              <DialogDescription>
                Are you sure you want to delete <strong>{user.profile.fullName}</strong>? This
                action cannot be undone.
              </DialogDescription>
              <DialogFooter>
                <Button variant="destructive" onClick={handleDelete} disabled={isPending}>
                  Delete
                </Button>
                <DialogClose asChild>
                  <Button type="button" variant="outline" disabled={isPending}>
                    Cancel
                  </Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </>
  );
}
