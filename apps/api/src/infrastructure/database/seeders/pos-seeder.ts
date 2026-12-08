import { OrderStatus } from '@/domain/entities/enums/order.enum';
import { PaymentMethod, PaymentStatus } from '@/domain/entities/enums/payment.enum';
import { Seeder } from '@/domain/infrastructures/database.interface';
import { calculateRounding } from '@/helpers/common.helper';
import {
  Category,
  PrismaClient,
  Product,
  ProductHasCategory,
} from '@/infrastructure/database/prisma/generated/client';
import {
  OrderCreateManyInput,
  OrderItemCreateManyInput,
  PaymentCreateManyInput,
} from '@/infrastructure/database/prisma/generated/models';
import { faker } from '@faker-js/faker';
import axios from 'axios';
import 'dotenv/config';
import _ from 'lodash';
import Progress from 'ts-progress';

const TOTAL_PRODUCTS = Number(process.env.TOTAL_PRODUCTS) || 500_000;
const TOTAL_ORDERS = Number(process.env.TOTAL_ORDERS) || 250_000;

const CHUNK = 1000;
const DAY_MS = 86_400_000;
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

const weightedPaymentMethods = [
  ...Array(25).fill(PaymentMethod.CASH),
  ...Array(30).fill(PaymentMethod.QRIS),
  ...Array(15).fill(PaymentMethod.VA_BCA),
  ...Array(10).fill(PaymentMethod.VA_BNI),
  ...Array(10).fill(PaymentMethod.VA_BRI),
  ...Array(10).fill(PaymentMethod.VA_MANDIRI),
] as PaymentMethod[];

export default class PosSeeder implements Seeder {
  constructor(private prisma: PrismaClient) {}

  async execute(): Promise<void> {
    const categories = await this.seedCategories();
    const products = await this.seedProducts(categories);
    await this.seedProductDiscountCycles(products);
    await this.seedOrders(products);
  }

  async executePortfolio(
    products: Product[],
    { cashierId, customerIds }: { cashierId: number; customerIds: number[] },
  ): Promise<void> {
    if (!products.length) throw new Error('Portfolio sales require products.');
    if (!customerIds.length) throw new Error('Portfolio sales require customers.');

    const now = Date.now();
    const today = Math.floor((now + JAKARTA_OFFSET_MS) / DAY_MS) * DAY_MS - JAKARTA_OFFSET_MS;
    const sales = Array.from({ length: 60 }, (_, daysAgo) => {
      const dailyCount = daysAgo < 30 ? 2 + ((daysAgo * 7 + 2) % 4) : 1 + (daysAgo % 2);
      return Array.from({ length: dailyCount }, (_, slot) => ({ daysAgo, slot }));
    }).flat();

    await this.prisma.$transaction(
      async (tx) => {
        // Discount cycles have no unique seed key, so serialize these repeatable seed writes.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(73042791)`;
        const existingOrders = await tx.$queryRaw<
          { id: number; demoSaleIndex: number | null; orderNumber: string }[]
        >`
          SELECT id, meta->'demoSaleIndex' AS "demoSaleIndex", "orderNumber"
          FROM orders
          WHERE jsonb_typeof(meta->'demoSaleIndex') = 'number'
             OR "orderNumber" ~ '^PORTFOLIO-[0-9]{4}$'
        `;
        const [invoice] = await tx.$queryRaw<{ lastNumber: bigint }[]>`
          SELECT COALESCE(MAX(substring("orderNumber" FROM 5)::bigint), 0) AS "lastNumber"
          FROM orders WHERE "orderNumber" ~ '^INV-[0-9]{6,18}$'
        `;
        let invoiceNumber = invoice.lastNumber;
        const nextInvoice = () => `INV-${String(++invoiceNumber).padStart(6, '0')}`;
        const seededSales = new Set<number>();

        for (const { id, demoSaleIndex, orderNumber } of existingOrders) {
          if (demoSaleIndex !== null) {
            seededSales.add(demoSaleIndex);
            continue;
          }

          const index = Number(orderNumber.slice('PORTFOLIO-'.length)) - 1;
          if (index < 0 || index >= sales.length) continue;
          await tx.$executeRaw`
            UPDATE orders
            SET "orderNumber" = ${nextInvoice()},
                meta = replace(COALESCE(meta, '{}'::jsonb)::text, '"sku": "PORTFOLIO-', '"sku": "')::jsonb
                  || jsonb_build_object('demoSaleIndex', ${index}::integer)
            WHERE id = ${id}
          `;
          await tx.$executeRaw`
            UPDATE order_items
            SET meta = replace(meta::text, '"sku": "PORTFOLIO-', '"sku": "')::jsonb
            WHERE "orderId" = ${id}
          `;
          seededSales.add(index);
        }

        for (const [index, { daysAgo, slot }] of sales.entries()) {
          if (seededSales.has(index)) continue;

          const pending = index === 0;
          const method = pending ? PaymentMethod.QRIS : weightedPaymentMethods[(index * 37) % 100];
          const cash = method === PaymentMethod.CASH;
          const orderTime =
            daysAgo === 0
              ? Math.max(today, now - slot * 35 * 60 * 1000)
              : today - daysAgo * DAY_MS + (8 + slot * 3) * 60 * 60 * 1000;
          const createdAt = new Date(orderTime);
          const expired = !cash && index % 13 === 0 && daysAgo > 0;
          const cancelled = !cash && !pending && !expired && index % 17 === 0;
          const status = pending
            ? OrderStatus.PENDING
            : expired
              ? OrderStatus.EXPIRED
              : cancelled
                ? OrderStatus.CANCELLED
                : OrderStatus.COMPLETED;
          const paymentStatus = this.paymentStatusForOrder(status);
          const paidAt =
            status === OrderStatus.COMPLETED ? new Date(Math.min(now, orderTime + 60_000)) : null;
          const expiredAt = cash ? null : new Date(orderTime + 15 * 60_000);
          const updatedAt = paidAt ?? (expired ? expiredAt : null) ?? createdAt;
          const items = Array.from(
            { length: Math.min(products.length, 1 + (index % 4)) },
            (_, item) => {
              const product = products[(index * 11 + item) % products.length];
              const { id, name, imagePath, price, sku } = product;
              const quantity = 1 + ((index + item) % 3);
              return {
                productId: id,
                unitPrice: price,
                quantity,
                totalPrice: price * quantity,
                meta: { product: { id, name, imagePath, price, sku } },
                createdAt,
                updatedAt,
              };
            },
          );
          const subtotal = _.sumBy(items, 'totalPrice');
          const payment = cash ? calculateRounding(subtotal) : { total: subtotal, rounding: 0 };
          const amount = cash ? Math.ceil(payment.total / 5_000) * 5_000 : payment.total;

          await tx.order.create({
            data: {
              orderNumber: nextInvoice(),
              userId: cashierId,
              customerId: index % 3 === 0 ? null : customerIds[index % customerIds.length],
              status,
              subtotal,
              total: subtotal,
              createdAt,
              updatedAt,
              meta: {
                demoSaleIndex: index,
                products: items.map(({ meta }) => ({
                  ...meta.product,
                  snapshotAt: createdAt.toISOString(),
                })),
              },
              orderItems: { create: items },
              payment: {
                create: {
                  method,
                  status: paymentStatus,
                  subtotal,
                  ...payment,
                  amount,
                  change: amount - payment.total,
                  paidAt,
                  expiredAt,
                  createdAt,
                  updatedAt,
                },
              },
            },
          });
        }

        const discounts = this.productDiscountCycles(products.slice(0, 8), now, (price) =>
          Math.round(price * 0.1),
        );
        const existingDiscounts = await tx.productDiscountCycle.findMany({
          where: { productId: { in: discounts.map(({ productId }) => productId) } },
          select: { productId: true },
        });
        const discountedProducts = new Set(existingDiscounts.map(({ productId }) => productId));
        await tx.productDiscountCycle.createMany({
          data: discounts.filter(({ productId }) => !discountedProducts.has(productId)),
        });
      },
      { timeout: 30_000 },
    );

    console.info(`✅ Portfolio sales and discounts ready (${sales.length} orders)`);
  }

  private paymentStatusForOrder(status: OrderStatus) {
    if (status === OrderStatus.COMPLETED) return PaymentStatus.SUCCESS;
    if (status === OrderStatus.EXPIRED) return PaymentStatus.EXPIRED;
    if (status === OrderStatus.CANCELLED) return PaymentStatus.CANCELLED;
    return PaymentStatus.PENDING;
  }

  private productDiscountCycles(
    products: Product[],
    now: number,
    discountAmount: (price: number) => number,
  ) {
    return products.map((product, index) => {
      const amount = Math.min(discountAmount(product.price), product.price);
      const active = {
        productId: product.id,
        amount,
        startDate: new Date(now - DAY_MS),
        endDate: new Date(now + 7 * DAY_MS),
      };

      // 4 variasi: aktif berkuota, aktif unlimited, mendatang, kedaluwarsa
      switch (index % 4) {
        case 0:
          return { ...active, quota: 100 };
        case 1:
          return { ...active, quota: null };
        case 2:
          return {
            ...active,
            quota: null,
            startDate: new Date(now + DAY_MS),
          };
        default:
          return {
            ...active,
            quota: null,
            startDate: new Date(now - 14 * DAY_MS),
            endDate: new Date(now - 7 * DAY_MS),
          };
      }
    });
  }

  private async seedProductDiscountCycles(products: Product[]) {
    const data = this.productDiscountCycles(_.sampleSize(products, 20), Date.now(), (price) =>
      Math.round(price * faker.number.float({ min: 0.05, max: 0.15 })),
    );
    await this.prisma.productDiscountCycle.createMany({ data });

    console.info('✅ Seed Product Discount Cycles');
  }

  private async seedCategories() {
    const data = Array.from({ length: 100 }, () => ({
      name: faker.commerce.department(),
      description: faker.commerce.productDescription(),
    }));

    const categories = (await this.prisma.category.createManyAndReturn({
      data,
      skipDuplicates: true,
    })) as unknown as Promise<Category[]>;

    console.info('✅ Seed Categories');

    return categories;
  }

  private async seedProducts(categories: Category[]) {
    const images = await this.getDummyImages();

    let productProgress = Progress.create({
      updateFrequency: 150,
      total: TOTAL_PRODUCTS,
      title: `Seed Products: ${TOTAL_PRODUCTS}`,
      pattern:
        'Seeding: {bar.white.red.40} {percent} | Remaining: {remaining} | Elapsed: {elapsed}',
    });

    let products: Product[] = [];

    for (let chunk = 0; chunk < TOTAL_PRODUCTS; chunk += CHUNK) {
      const data = Array.from(
        { length: Math.min(CHUNK, TOTAL_PRODUCTS - chunk) },
        (__: unknown, i: number) => {
          const { images: dummyImages } = _.sample(images) ?? { thumbnail: undefined, images: [] };
          const index = chunk + i;
          const price = faker.number.int({ min: 5000, max: 500000 });
          const cost = Math.round(price * faker.number.float({ min: 0.3, max: 0.7 }));
          return {
            name: `${_.sample([
              faker.commerce.productName(),
              faker.food.fruit(),
              faker.food.vegetable(),
              faker.food.dish(),
              faker.commerce.product(),
            ])}-${faker.number.int({ max: 1000 })}`,
            imagePath: _.sample(dummyImages) ?? null,
            description: faker.helpers.maybe(() => faker.commerce.productDescription(), {
              probability: 0.8,
            }),
            price,
            cost,
            sku: `SKU-${String(index).padStart(8, '0')}${faker.string.alphanumeric(4)}`,
            barcode: `${faker.string.numeric(9)}${String(index).padStart(4, '0')}`,
            stock: faker.number.int({ min: 10, max: 200 }),
            isActive: faker.datatype.boolean(0.9),
          };
        },
      );
      products = [
        ...products,
        ...(await this.prisma.product.createManyAndReturn({ data, skipDuplicates: true })),
      ];
      data.forEach(() => productProgress.update());
    }
    productProgress.done();

    let productCategoriesProgress = Progress.create({
      updateFrequency: 150,
      total: products.length,
      title: `Seed Products Has Categories: ${products.length}`,
      pattern:
        'Seeding: {bar.white.red.40} {percent} | Remaining: {remaining} | Elapsed: {elapsed}',
    });

    for (let chunk = 0; chunk < products.length; chunk += CHUNK) {
      const productHasCategories: ProductHasCategory[] = [];
      const data = Array.from(
        { length: Math.min(CHUNK, products.length - chunk) },
        (__: unknown, i: number) => {
          const product = products[chunk + i];
          _.sampleSize(categories, faker.number.int({ min: 1, max: 5 })).map((category) =>
            productHasCategories.push({ productId: product.id, categoryId: category.id }),
          );
        },
      );
      await this.prisma.productHasCategory.createMany({
        data: productHasCategories,
        skipDuplicates: true,
      });
      data.forEach(() => productCategoriesProgress.update());
    }

    productCategoriesProgress.done();

    return products;
  }

  private async getDummyImages() {
    interface Product {
      thumbnail: string;
      images: string[];
    }
    interface DummyJsonResponse {
      products: Product[];
    }
    const { data } = await axios.get<DummyJsonResponse>('https://dummyjson.com/products', {
      params: { limit: 200 },
    });

    return data.products.map((p) => ({ thumbnail: p.thumbnail, images: p.images }));
  }

  private async seedOrders(products: Product[]) {
    const users = await this.prisma.user.findMany({ select: { id: true }, where: { roleId: 1 } });
    if (users.length < 1) return;
    const countAllUsers = await this.prisma.user.count();

    let progress = Progress.create({
      updateFrequency: 150,
      total: TOTAL_ORDERS,
      title: `Seed Orders and Payments: ${TOTAL_ORDERS}`,
      pattern:
        'Seeding: {bar.white.red.40} {percent} | Remaining: {remaining} | Elapsed: {elapsed}',
    });

    for (let chunk = 1; chunk <= TOTAL_ORDERS; chunk += CHUNK) {
      const orders: OrderCreateManyInput[] = [];
      const orderItems: OrderItemCreateManyInput[] = [];
      const payments: PaymentCreateManyInput[] = [];

      Array.from({ length: Math.min(CHUNK, TOTAL_ORDERS - chunk) }, (__: unknown, i: number) => {
        const id = chunk + i;
        const cashier = _.sample(users);

        const paymentMethod = _.sample(weightedPaymentMethods)!;
        const status =
          paymentMethod === PaymentMethod.CASH
            ? _.sample([OrderStatus.COMPLETED, OrderStatus.CANCELLED])!
            : _.sample([OrderStatus.PENDING, OrderStatus.COMPLETED, OrderStatus.EXPIRED])!;

        const itemsCount = faker.number.int({ min: 1, max: 5 });
        const selectedProducts = _.sampleSize(products, itemsCount);

        const orderItemsData = selectedProducts.map((product) => {
          const quantity = faker.number.int({ min: 1, max: 5 });
          const unitPrice = product.price;
          const totalPrice = unitPrice * quantity;
          orderItems.push({ orderId: id, productId: product.id, quantity, unitPrice, totalPrice });
          return { productId: product.id, quantity, unitPrice, totalPrice };
        });

        const subtotal = _.sumBy(orderItemsData, 'totalPrice');
        const totalDiscount = faker.number.int({ min: 0, max: subtotal });
        const total = subtotal - totalDiscount;

        const paymentStatus = this.paymentStatusForOrder(status);

        const { rounding, total: totalRounding } =
          paymentMethod === PaymentMethod.CASH ? calculateRounding(total) : { rounding: 0, total };

        const paidAt = paymentStatus !== PaymentStatus.SUCCESS ? undefined : faker.date.anytime();
        const orderNumber = `INV-${String(id).padStart(6, '0')}`;

        const createdAt = faker.date.anytime();
        const updatedAt = createdAt;
        orders.push({
          id,
          customerId: null,
          userId: faker.number.int({ min: 1, max: countAllUsers }),
          orderNumber,
          subtotal,
          totalDiscount,
          total,
          status,
          notes: faker.helpers.maybe(() => faker.lorem.sentence(), { probability: 0.3 }),
          createdAt,
          updatedAt,
        });
        payments.push({
          orderId: id,
          subtotal,
          rounding,
          total: totalRounding,
          amount: totalRounding,
          method: paymentMethod,
          status: paymentStatus,
          paidAt,
          createdAt,
          updatedAt,
        });
      });

      await this.prisma.order.createMany({ data: orders, skipDuplicates: true });
      await this.prisma.orderItem.createMany({ data: orderItems, skipDuplicates: true });
      await this.prisma.payment.createMany({ data: payments, skipDuplicates: true });

      payments.map(() => progress.update());
    }

    progress.done();

    // Sinkronkan sequence ke MAX(id) agar create() berikutnya tidak bentrok
    // (createMany dengan id eksplisit tidak mengadvances autoincrement sequence)
    await this.prisma.$executeRaw`
      SELECT setval(
        pg_get_serial_sequence('orders', 'id'),
        (SELECT COALESCE(MAX(id), 0) FROM orders) + 1,
        false
      )
    `;
  }
}
