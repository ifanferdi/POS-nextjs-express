'use server';

import { auth } from '@/auth';
import { ActionResult, PaginatedResponse, Product, ProductRelation } from '@/domain';
import * as api from '@/features/products/api';
import {
  CreateProductInput,
  CreateProductSchema,
  GetAllProductParams,
  UpdateProductInput,
  UpdateProductSchema,
} from '@/features/products/schema';
import { ApiRequestError } from '@/lib/api-server';
import { guard } from '@/lib/helper';
import { PERMISSION, requirePermission } from '@/lib/permission';
import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';

export async function createProductAction(
  input: CreateProductInput,
): Promise<ActionResult<Product>> {
  const validate = CreateProductSchema.safeParse(input);
  if (!validate.success) return { success: false, error: 'Invalid input.' };

  return await guard(async () => {
    const session = await auth();
    requirePermission(session?.user.permissions, [PERMISSION.MANAGE_PRODUCT]);

    await api.createProduct(validate.data);
    revalidatePath('/products');

    return { success: true };
  }, 'Failed to create product.');
}

export async function updateProductAction(
  id: number,
  input: UpdateProductInput,
): Promise<ActionResult<Product>> {
  return await guard(async () => {
    const validate = UpdateProductSchema.safeParse(input);
    if (!validate.success) throw new Error(validate.error.message);

    const session = await auth();
    requirePermission(session?.user.permissions, [PERMISSION.MANAGE_PRODUCT]);

    await api.updateProduct(id, validate.data);
    revalidatePath('/products');

    return { success: true };
  }, 'Failed to change product.');
}

export async function deleteProductAction(id: number): Promise<ActionResult<Product>> {
  return await guard(async () => {
    const session = await auth();
    requirePermission(session?.user.permissions, [PERMISSION.MANAGE_PRODUCT]);

    await api.deleteProduct(id);
    revalidatePath('/products');

    return { success: true };
  }, 'Failed to delete product.');
}

export async function getAllProductsAction<T = Product>(
  params: GetAllProductParams,
): Promise<PaginatedResponse<T>> {
  return await guard(async () => await api.getAllProducts(params), 'Failed to fetch products.');
}

export async function getCartProductsAction(ids: number[]) {
  const session = await auth();
  requirePermission(session?.user.permissions, [PERMISSION.SHOW_PRODUCT]);

  const productIds = Array.isArray(ids)
    ? [...new Set(ids.slice(0, 20).filter((id) => Number.isSafeInteger(id) && id > 0))]
    : [];

  return Promise.all(
    productIds.map(async (id) => {
      try {
        const product = await api.getProductById<Product>(id, [ProductRelation.DISCOUNT_CYCLES]);
        return { id, product: product ?? undefined };
      } catch (error) {
        unstable_rethrow(error);
        return {
          id,
          product: error instanceof ApiRequestError && error.status === 404 ? null : undefined,
        };
      }
    }),
  );
}

/** Ambil URL terbaru gambar produk managed saat URL lama gagal dimuat. */
export async function refreshProductImageUrlAction(id: number): Promise<string | null> {
  return await guard(async () => {
    if (!Number.isSafeInteger(id) || id < 1) return null;

    const session = await auth();
    requirePermission(session?.user.permissions, [PERMISSION.SHOW_PRODUCT]);

    const product = await api.getProductById<Product>(id);
    return product.imagePath?.startsWith('products/') ? product.imageUrl : null;
  }, 'Failed to refresh product image.');
}
