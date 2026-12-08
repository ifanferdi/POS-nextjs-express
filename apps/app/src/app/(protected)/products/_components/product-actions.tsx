'use client';

import { ProductFormDialog } from '@/app/(protected)/products/_components/product-form-dialog';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { CategoryOption, ProductList } from '@/domain';
import { deleteProductAction } from '@/features/products/action';
import { EyeIcon, MoreHorizontalIcon, PencilIcon, TrashIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';

interface ProductActionsProps {
  product: ProductList;
  categories: CategoryOption[];
  canManage: boolean;
}

export function ProductActions({ product, categories, canManage }: ProductActionsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const isProductTable = pathname === '/products';
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    startTransition(async () => {
      const result = await deleteProductAction(product.id);
      if (!result.success) {
        toast.error(result.error ?? 'Failed to delete product.');
        return;
      }

      toast.success('Product deleted successfully.');
      setDeleteOpen(false);
      if (pathname !== '/products') router.push('/products');
    });
  }

  return (
    <div className="inline-flex gap-1">
      {isProductTable ? (
        <>
          <Button
            variant="ghost"
            size="icon-sm"
            asChild
            aria-label={`View ${product.name}`}
            title="View"
            className="text-muted-foreground hover:bg-info/10 hover:text-info active:scale-90 max-md:size-11 pointer-coarse:size-11"
          >
            <Link href={`/products/${product.id}`}>
              <EyeIcon />
            </Link>
          </Button>
          {canManage && (
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Edit ${product.name}`}
                title="Edit"
                onClick={() => setEditOpen(true)}
                className="text-muted-foreground hover:bg-info/10 hover:text-info active:scale-90 max-md:size-11 pointer-coarse:size-11"
              >
                <PencilIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Delete ${product.name}`}
                title="Delete"
                onClick={() => setDeleteOpen(true)}
                className="text-destructive hover:bg-destructive/10 hover:text-destructive active:scale-90 max-md:size-11 pointer-coarse:size-11"
              >
                <TrashIcon />
              </Button>
            </>
          )}
        </>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Product actions">
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-36">
            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href={`/products/${product.id}`}>
                <EyeIcon />
                <span>Detail</span>
              </Link>
            </DropdownMenuItem>
            {canManage && (
              <>
                <DropdownMenuItem onClick={() => setEditOpen(true)} className="cursor-pointer">
                  <PencilIcon className="mr-1" />
                  <span>Edit</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => setDeleteOpen(true)}
                  className="cursor-pointer"
                >
                  <TrashIcon className="mr-1" />
                  <span>Delete</span>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {canManage && (
        <>
          <ProductFormDialog
            mode="edit"
            product={product}
            categories={categories}
            editOpen={editOpen}
            onOpenChange={setEditOpen}
          />

          <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete Product</DialogTitle>
              </DialogHeader>
              <DialogDescription>
                Are you sure you want to delete <strong>{product.name}</strong>? This action cannot
                be undone.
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
    </div>
  );
}
