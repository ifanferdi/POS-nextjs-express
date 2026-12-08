import { DiscountBadge, PriceTag, QuotaBadge } from '@/components/shared/discount';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Product } from '@/domain';
import { refreshProductImageUrlAction } from '@/features/products/action';
import { useFreshImageUrl } from '@/hooks/use-fresh-image-url';
import { getActiveDiscount } from '@/lib/helper';
import { cn } from '@/lib/utils';
import { Loader2Icon, MinusIcon, PackageIcon, PlusIcon, XIcon } from 'lucide-react';
import Image from 'next/image';
import { useState } from 'react';
import {
  CartItem,
  cartItemFromProduct,
  splitCartItem,
  useCartStore,
} from '../../../store/pos-cart-store';

export function ProductCard({
  product,
  items,
  onAdd,
  eagerImage,
}: {
  product: Product;
  items: CartItem[];
  eagerImage: boolean;
  onAdd: (item: Omit<CartItem, 'quantity'>, quantity?: number) => void;
}) {
  const setItem = useCartStore((s) => s.setItem);
  const inc = useCartStore((s) => s.inc);
  const dec = useCartStore((s) => s.dec);
  const remove = useCartStore((s) => s.remove);

  const cartItem = items.find((i) => i.productId === product.id);
  const qty = cartItem?.quantity ?? 0;
  const added = qty > 0;
  const discount = getActiveDiscount(product.discount);
  const finalPrice = discount?.finalPrice ?? product.price;
  const promoInCart = cartItem ? splitCartItem(cartItem).promoQty : 0;
  const remainingQuota =
    discount?.remainingQuota == null ? null : Math.max(0, discount.remainingQuota - promoInCart);

  return (
    <div
      className={cn(
        'bg-card group flex flex-col overflow-hidden rounded-lg border transition-all duration-300',
        added ? 'border-primary' : 'hover:shadow-lg hover:-translate-y-1',
      )}
    >
      <div className="relative aspect-square w-full bg-muted-foreground/20 dark:bg-muted-foreground/20">
        <ProductImage
          productId={product.id}
          imagePath={product.imagePath}
          imageUrl={product.imageUrl}
          name={product.name}
          eager={eagerImage}
        />
      </div>
      <div className="flex flex-1 flex-col gap-1 p-2">
        <p className="line-clamp-1 text-sm font-medium">{product.name}</p>
        <PriceTag price={product.price} finalPrice={finalPrice} className="text-sm" />
        <div className="flex flex-wrap items-center gap-1">
          <p className="text-xs text-muted-foreground">Stock: {product.stock}</p>
          {discount && (
            <>
              <DiscountBadge price={product.price} amount={discount.amount} />{' '}
              <QuotaBadge remainingQuota={remainingQuota} />
            </>
          )}
        </div>

        {!added ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={`Add ${product.name} to cart`}
            onClick={() => onAdd(cartItemFromProduct(product))}
            className="mt-auto min-h-11 w-full hover:bg-muted lg:min-h-7 dark:hover:bg-muted"
          >
            + Add
          </Button>
        ) : (
          <div className="mt-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => remove(product.id)}
              className="flex size-11 shrink-0 items-center justify-center rounded-md border border-border/60 text-destructive transition hover:bg-destructive hover:text-white focus-visible:ring-2 focus-visible:ring-ring max-[390px]:w-7 lg:size-7"
              aria-label={`Remove ${product.name} from cart`}
            >
              <XIcon className="size-3.5" />
            </button>
            <div className="flex min-w-0 flex-1 items-center justify-between rounded-md border border-border/60">
              <button
                type="button"
                onClick={() => dec(product.id)}
                className="flex size-11 shrink-0 items-center justify-center text-muted-foreground transition hover:bg-primary hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring max-[390px]:w-7 lg:size-7 rounded-s-md"
                aria-label={`Decrease ${product.name} quantity`}
              >
                <MinusIcon className="size-3.5" />
              </button>
              <Input
                aria-label={`${product.name} quantity`}
                type="text"
                inputMode="numeric"
                value={qty}
                onChange={(e) => setItem(product.id, Number(e.target.value.replace(/\D/g, '')) || 0)}
                className="h-11 w-0 min-w-0 flex-1 appearance-none border-0 bg-transparent dark:bg-transparent px-0 text-center font-medium tabular-nums focus-visible:ring-0 lg:h-7 [&::-webkit-inner-spin-button]:appearance-none"
              />
              <button
                type="button"
                onClick={() => inc(product.id)}
                className="flex size-11 shrink-0 items-center justify-center rounded-e-md text-muted-foreground transition hover:bg-primary hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring max-[390px]:w-7 lg:size-7"
                aria-label={`Increase ${product.name} quantity`}
              >
                <PlusIcon className="size-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface ProductImageProps {
  productId: number;
  imagePath: string | null;
  imageUrl: string | null;
  name: string;
  eager: boolean;
}
function ProductImage({ productId, imagePath, imageUrl, name, eager }: ProductImageProps) {
  const { src, isManaged, hasError, onError } = useFreshImageUrl(
    imageUrl,
    imagePath,
    'products/',
    () => refreshProductImageUrlAction(productId),
  );
  const [isLoading, setIsLoading] = useState(true);

  if (!src || hasError)
    return (
      <div className="flex size-full items-center justify-center">
        <PackageIcon className="size-10 text-muted-foreground" />
      </div>
    );

  return (
    <>
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Loader2Icon className="size-8 text-muted-foreground motion-safe:animate-spin" />
        </div>
      )}
      <Image
        src={src}
        alt={name}
        fill
        className={`object-cover transition-all duration-300 group-hover:scale-105 ${isLoading ? 'opacity-0' : 'opacity-100'}`}
        sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, (max-width: 1279px) 26vw, 20vw"
        loading={eager ? 'eager' : 'lazy'}
        unoptimized={isManaged}
        onLoad={() => setIsLoading(false)}
        onError={() => {
          setIsLoading(false);
          onError();
        }}
      />
    </>
  );
}
