-'use client';

import { Button } from '@/components/shared/button';
import { Input } from '@/components/ui/input';
import { options } from '@/config/config';
import { CategoryOption, PaginatedResponse, Product, ProductList, ProductRelation } from '@/domain';
import { getAllProductsAction, getCartProductsAction } from '@/features/products/action';
import { useSSE } from '@/hooks/use-sse';
import { cn } from '@/lib/utils';
import { InfiniteData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { SearchIcon, XIcon } from 'lucide-react';
import { RefObject, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { CartItem, reconcileCartItems, useCartStore } from '../../../store/pos-cart-store';
import { ProductCard } from './pos-product-card';
import { SkeletonCard } from './pos-product-grid-skeleton';

const PAGE_SIZE = options.posProductLength;
const PRODUCT_QUERY_KEY = ['pos', 'products'];

interface PosProductGridProps {
  products: ProductList[];
  totalProducts: number;
  categories: CategoryOption[];
  onAdd: (item: Omit<CartItem, 'quantity'>, quantity?: number) => void;
}

export function PosProductGrid({
  products: initialProducts,
  totalProducts: initialTotal,
  categories,
  onAdd,
}: PosProductGridProps) {
  const [query, setQuery] = useState('');
  const [categoryQuery, setCategoryQuery] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<Set<number>>(new Set());

  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [categorySearchOpen, setCategorySearchOpen] = useState(false);
  const [categorySearchHovered, setCategorySearchHovered] = useState(false);
  const categorySearchExpanded = categorySearchOpen || categorySearchHovered;
  const categorySearchId = useId();
  const categorySearchButton = useRef<HTMLButtonElement>(null);
  const categorySearchInput = useRef<HTMLInputElement>(null);
  const items = useCartStore((s) => s.items);

  const queryClient = useQueryClient();
  const catalogVersion = useRef(0);
  const {
    data,
    dataUpdatedAt,
    fetchNextPage,
    hasNextPage,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useInfiniteQuery({
    queryKey: PRODUCT_QUERY_KEY,
    queryFn: ({ pageParam }) =>
      getAllProductsAction<ProductList>({
        isActive: true,
        page: pageParam,
        limit: PAGE_SIZE,
        orderBy: ['name:asc'],
        with: [ProductRelation.CATEGORIES, ProductRelation.DISCOUNT_CYCLES],
      }),
    initialPageParam: 1,
    initialData: {
      pages: [
        {
          data: initialProducts,
          page: 1,
          limit: PAGE_SIZE,
          total: initialTotal,
          totalPages: Math.ceil(initialTotal / PAGE_SIZE),
        },
      ],
      pageParams: [1],
    },
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
  });

  useSSE<Pick<Product, 'id'> & Partial<Pick<Product, 'isActive'>>>({
    events: ['product.create', 'product.update', 'product.delete'],
    onEvent: ({ action, data: changedProducts }) => {
      catalogVersion.current += 1;
      const unavailableIds = new Set(
        changedProducts
          .filter((product) => action === 'delete' || product.isActive === false)
          .map((product) => product.id),
      );
      if (unavailableIds.size) {
        syncCart([], unavailableIds);
        queryClient.setQueryData<InfiniteData<PaginatedResponse<ProductList>>>(
          PRODUCT_QUERY_KEY,
          (catalog) =>
            catalog && {
              ...catalog,
              pages: catalog.pages.map((page) => ({
                ...page,
                data: page.data.filter((product) => !unavailableIds.has(product.id)),
              })),
            },
        );
      }

      // Stream payloads omit catalog relationships such as eligible discounts.
      void queryClient.invalidateQueries({ queryKey: PRODUCT_QUERY_KEY });
    },
  });

  useEffect(() => {
    const products = data.pages.flatMap((page) => page.data);
    syncCart(products);

    // Items added on earlier visits may be outside the loaded catalog pages.
    const loadedIds = new Set(products.map((product) => product.id));
    const missingIds = useCartStore
      .getState()
      .items.map((item) => item.productId)
      .filter((id) => !loadedIds.has(id));
    if (!missingIds.length) return;

    const version = catalogVersion.current;
    let cancelled = false;
    async function refreshMissingItems() {
      let offset = 0;
      while (offset < missingIds.length) {
        const result = await getCartProductsAction(missingIds.slice(offset));
        const currentCatalog = queryClient.getQueryState<typeof data>(PRODUCT_QUERY_KEY);
        if (
          result.length === 0 ||
          cancelled ||
          version !== catalogVersion.current ||
          currentCatalog?.dataUpdatedAt !== dataUpdatedAt ||
          currentCatalog.data?.pages !== data.pages
        )
          return;

        syncCart(
          result.flatMap(({ product }) => (product ? [product] : [])),
          new Set(result.filter(({ product }) => product === null).map(({ id }) => id)),
        );
        offset += result.length;
      }
    }
    void refreshMissingItems().catch(() => {
      // Keep cart state when a lookup could not be completed.
    });

    return () => {
      cancelled = true;
    };
  }, [data.pages, dataUpdatedAt, queryClient]);

  useEffect(() => {
    if (categorySearchOpen) categorySearchInput.current?.focus();
  }, [categorySearchOpen]);

  const filteredCategories = useMemo(() => {
    const q = categoryQuery.trim().toLowerCase();
    return q ? categories.filter((c) => c.name.toLowerCase().includes(q)) : categories;
  }, [categories, categoryQuery]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.pages
      .flatMap((page) => page.data)
      .filter((p) => {
        const matchQuery = !q || p.name.toLowerCase().includes(q);
        const matchCategory =
          selectedCategories.size === 0 || p.categories?.some((c) => selectedCategories.has(c.id));
        return matchQuery && matchCategory;
      });
  }, [data.pages, query, selectedCategories]);

  function toggleCategory(id: number) {
    setSelectedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleAll() {
    setSelectedCategories(new Set());
    setCategoryQuery('');
    setCategorySearchOpen(false);
    setCategorySearchHovered(false);
  }

  function closeCategorySearch() {
    setCategorySearchOpen(false);
    setCategorySearchHovered(false);
    setCategoryQuery('');
    categorySearchButton.current?.focus();
  }

  const loadMore = useCallback(async () => {
    if (isFetching || !hasNextPage) return;

    try {
      await fetchNextPage({ cancelRefetch: false, throwOnError: true });
    } catch {
      toast.error('Failed to load products.');
    }
  }, [fetchNextPage, hasNextPage, isFetching]);

  useLoadingOnScroll(
    loadMore,
    isFetching,
    hasNextPage && !isFetchNextPageError,
    sentinelRef,
    scrollRef,
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-2 pb-2">
        <div className="relative">
          <SearchIcon
            id="search-product"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground not-focus-visible"
          />
          <Input
            aria-label="Search products"
            placeholder="Search products..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-11 pr-12 pl-8 lg:h-10 lg:pr-8"
            autoFocus
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted-foreground hover:text-foreground lg:w-8"
              aria-label="Clear search"
            >
              <XIcon className="size-4" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div
            className={cn(
              'relative flex h-10 shrink-0 cursor-pointer items-center rounded-md transition-all duration-300',
              categorySearchExpanded ? 'w-40' : 'w-8',
            )}
            onFocus={() => setCategorySearchOpen(true)}
            onMouseEnter={() => setCategorySearchHovered(true)}
            onMouseLeave={() => setCategorySearchHovered(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                closeCategorySearch();
              }
            }}
            aria-label="Find category"
          >
            <SearchIcon className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
            <Input
              ref={categorySearchInput}
              placeholder={categorySearchExpanded ? 'Category...' : ''}
              value={categoryQuery}
              onChange={(e) => setCategoryQuery(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              className={cn(
                'h-8 text-xs!',
                categorySearchExpanded ? 'opacity-100 px-7' : 'pointer-events-none px-3',
              )}
            />
            {categorySearchExpanded && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeCategorySearch();
                }}
                onMouseDown={(e) => e.stopPropagation()}
                className="absolute right-1 flex size-6 items-center justify-center text-muted-foreground transition hover:text-foreground h-full"
                aria-label="Close category search"
              >
                <XIcon className="size-3.5" />
              </button>
            )}
          </div>
          <div className="flex flex-1 gap-1.5 overflow-x-auto scrollbar-none">
            <CategoryPill active={selectedCategories.size === 0} onClick={handleAll}>
              All
            </CategoryPill>
            {filteredCategories.map((c) => (
              <CategoryPill
                key={c.id}
                active={selectedCategories.has(c.id)}
                onClick={() => toggleCategory(c.id)}
              >
                {c.name}
              </CategoryPill>
            ))}
            {categorySearchExpanded && filteredCategories.length === 0 && (
              <p className="text-sm text-muted-foreground" role="status">
                No matching categories.
              </p>
            )}
          </div>
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto scrollbar-thin max-lg:pb-16">
        {filtered.length === 0 && !hasNextPage && !isFetchingNextPage ? (
          <div className="py-10 text-center text-sm text-muted-foreground">No products.</div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {filtered.map((p, index) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  items={items}
                  onAdd={onAdd}
                  eagerImage={index < 2}
                />
              ))}
              {isFetchingNextPage &&
                Array.from({ length: PAGE_SIZE }).map((_, i) => (
                  <SkeletonCard key={`skeleton-${i}`} />
                ))}
            </div>
            {hasNextPage && (
              <div ref={sentinelRef} className="flex justify-center pt-4">
                <Button
                  variant="outline"
                  onClick={loadMore}
                  className="min-h-11 lg:min-h-10"
                  disabled={isFetching}
                >
                  {isFetchingNextPage ? 'Loading...' : 'Load more'}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function syncCart(products: Product[], unavailableIds: ReadonlySet<number> = new Set()) {
  const { items } = useCartStore.getState();
  if (items.length === 0) return;

  const result = reconcileCartItems(items, products, unavailableIds);
  if (result.items === items) return;

  useCartStore.setState({ items: result.items });
  if (result.removed.length) toast.info(`Removed unavailable items: ${result.removed.join(', ')}`);
  if (result.updated.length) toast.info(`Cart updated: ${result.updated.join(', ')}`);
}

function CategoryPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'min-h-11 min-w-11 shrink-0 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors outline-offset-[-2px] focus-visible:outline-2 focus-visible:outline-ring lg:min-h-7 lg:min-w-0',
        active
          ? 'bg-primary text-primary-foreground'
          : 'border dark:border-foreground/30 border-foreground/20 text-muted-foreground dark:text-gray-300 hover:bg-muted dark:hover:bg-muted hover:border-muted dark:hover:border-muted',
      )}
    >
      {children}
    </button>
  );
}

function useLoadingOnScroll(
  loadMore: () => void,
  isFetchingNextPage: boolean,
  hasMore: boolean,
  sentinelRef: RefObject<HTMLDivElement | null>,
  scrollRef: RefObject<HTMLDivElement | null>,
) {
  useEffect(() => {
    if (isFetchingNextPage || !hasMore) return;

    const sentinel = sentinelRef.current;
    const root = scrollRef.current;
    if (!sentinel || !root) return;

    let timeout: ReturnType<typeof setTimeout>;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          clearTimeout(timeout);
          timeout = setTimeout(loadMore, 500);
        }
      },
      { root, rootMargin: '100px' },
    );
    observer.observe(sentinel);
    return () => {
      clearTimeout(timeout);
      observer.disconnect();
    };
  }, [loadMore, isFetchingNextPage, hasMore, sentinelRef, scrollRef]);
}
