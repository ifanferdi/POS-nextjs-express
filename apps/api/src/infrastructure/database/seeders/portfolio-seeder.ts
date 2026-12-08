import { prismaNonLogger as prisma } from '@/infrastructure/database/prisma/prisma';
import PosSeeder from '@/infrastructure/database/seeders/pos-seeder';
import RolePermissionSeeder from '@/infrastructure/database/seeders/role-permission-seeder';
import UserSeeder from '@/infrastructure/database/seeders/user-seeder';
import { Password } from '@/validations/base-validation';

type CatalogCategory = {
  name: string;
  description: string;
  imageFolder: string;
  products: readonly (readonly [slug: string, name: string, price: number, stock: number])[];
};

// The slugs are from the DummyJSON product catalog and point to each item's own photo.
const catalog: readonly CatalogCategory[] = [
  {
    name: 'Buah dan Sayur',
    description: 'Buah segar dan sayuran untuk kebutuhan sehari-hari.',
    imageFolder: 'groceries',
    products: [
      ['apple', 'Apel Merah', 8_000, 48],
      ['kiwi', 'Kiwi', 12_500, 24],
      ['lemon', 'Lemon', 7_500, 36],
      ['strawberry', 'Stroberi', 29_000, 18],
      ['cucumber', 'Mentimun', 5_000, 32],
      ['green-bell-pepper', 'Paprika Hijau', 13_500, 14],
    ],
  },
  {
    name: 'Bahan Masak',
    description: 'Bahan pokok dan protein untuk memasak di rumah.',
    imageFolder: 'groceries',
    products: [
      ['rice', 'Beras Putih', 26_000, 44],
      ['eggs', 'Telur Ayam', 28_500, 32],
      ['cooking-oil', 'Minyak Goreng', 21_000, 52],
      ['chicken-meat', 'Daging Ayam', 39_000, 20],
      ['beef-steak', 'Daging Sapi Potong', 75_000, 12],
      ['honey-jar', 'Madu', 42_000, 28],
    ],
  },
  {
    name: 'Minuman',
    description: 'Air mineral, susu, kopi, dan minuman siap saji.',
    imageFolder: 'groceries',
    products: [
      ['water', 'Air Mineral', 5_000, 96],
      ['juice', 'Jus Buah', 13_500, 40],
      ['milk', 'Susu Sapi', 19_500, 35],
      ['soft-drinks', 'Minuman Bersoda', 9_500, 62],
      ['nescafe-coffee', 'Nescafé Kopi Instan', 34_500, 38],
    ],
  },
  {
    name: 'Peralatan Dapur',
    description: 'Perlengkapan untuk menyiapkan, memasak, dan menyajikan makanan.',
    imageFolder: 'kitchen-accessories',
    products: [
      ['bamboo-spatula', 'Spatula Bambu', 18_000, 25],
      ['chopping-board', 'Talenan Kayu', 48_000, 17],
      ['carbon-steel-wok', 'Wajan Baja Karbon', 139_000, 14],
      ['glass', 'Gelas Bening', 15_000, 32],
      ['ice-cube-tray', 'Cetakan Es Batu', 16_500, 30],
      ['lunch-box', 'Kotak Bekal', 46_000, 21],
      ['fine-mesh-strainer', 'Saringan Dapur', 25_000, 19],
    ],
  },
];

const categories = catalog.map(({ name, description }) => ({ name, description }));
const products = catalog.flatMap(({ name: category, imageFolder, products }) =>
  products.map(([slug, name, price, stock]) => ({
    category,
    data: {
      name,
      price,
      cost: Math.round(price * 0.7),
      stock,
      sku: slug.toUpperCase(),
      imagePath: `https://cdn.dummyjson.com/product-images/${imageFolder}/${slug}/thumbnail.webp`,
    },
  })),
);

async function seedPortfolioCatalog() {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(73042791)`;
    await tx.category.createMany({ data: categories, skipDuplicates: true });
    for (const { data } of products) {
      await tx.product.updateMany({
        where: { sku: `PORTFOLIO-${data.sku}` },
        data: { sku: data.sku },
      });
    }
    await tx.product.createMany({ data: products.map(({ data }) => data), skipDuplicates: true });

    const savedCategories = await tx.category.findMany({
      where: { name: { in: categories.map(({ name }) => name) } },
      select: { id: true, name: true },
    });
    const savedProducts = await tx.product.findMany({
      where: { sku: { in: products.map(({ data }) => data.sku) } },
      orderBy: { sku: 'asc' },
    });

    const categoryIds = new Map(savedCategories.map(({ id, name }) => [name, id]));
    const productIds = new Map(savedProducts.map(({ id, sku }) => [sku, id]));
    await tx.productHasCategory.createMany({
      data: products.map(({ category, data }) => {
        const categoryId = categoryIds.get(category);
        const productId = productIds.get(data.sku);
        if (categoryId === undefined || productId === undefined) {
          throw new Error(`Missing portfolio category or product for ${data.sku}`);
        }
        return { categoryId, productId };
      }),
      skipDuplicates: true,
    });

    return savedProducts;
  });
}

async function seedPortfolio() {
  const password = Password.safeParse(process.env.PORTFOLIO_SEED_PASSWORD);
  if (!password.success) {
    throw new Error('Set PORTFOLIO_SEED_PASSWORD to a password with 8 to 255 characters.');
  }

  await new RolePermissionSeeder(prisma).executePortfolio();
  const accounts = await new UserSeeder(prisma).executePortfolio(password.data);
  const savedProducts = await seedPortfolioCatalog();
  await new PosSeeder(prisma).executePortfolio(savedProducts, accounts);

  console.info(
    `Portfolio catalog ready with ${products.length} products and ${categories.length} categories.`,
  );
}

seedPortfolio()
  .catch((error) => {
    console.error('Failed to seed portfolio catalog:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
