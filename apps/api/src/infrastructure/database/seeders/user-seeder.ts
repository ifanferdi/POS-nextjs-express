import { Gender } from '@/domain/entities/enums/user.enum';
import { Seeder } from '@/domain/infrastructures/database.interface';
import { calculateAge } from '@/helpers/common.helper';
import * as argon2 from '@/helpers/password.helper';
import { PrismaClient } from '@/infrastructure/database/prisma/generated/client';
import { faker } from '@faker-js/faker';
import _ from 'lodash';

export default class UserSeeder implements Seeder {
  constructor(private prisma: PrismaClient) {}

  public TOTAL_USER = 100;

  async execute(): Promise<void> {
    await this.seedUser();
  }

  async executePortfolio(password: string): Promise<{ cashierId: number; customerIds: number[] }> {
    const customerUsernames = [
      'user',
      ...Array.from({ length: 9 }, (_, index) => `user${index + 2}`),
    ];
    const roles = _.keyBy(await this.prisma.role.findMany(), 'name');
    const passwordHash = await argon2.hash(password);
    const demoUsers = [
      this.factoryUser('admin', roles['Admin'].id, passwordHash),
      ...customerUsernames.map((username) =>
        this.factoryUser(username, roles['User'].id, passwordHash),
      ),
    ];

    return this.prisma.$transaction(async (tx) => {
      const createdUsers = await tx.user.createManyAndReturn({
        data: demoUsers.map(({ profile, ...user }) => user),
        select: { id: true, username: true },
        skipDuplicates: true,
      });
      const profiles = _.keyBy(demoUsers, 'username');
      if (createdUsers.length > 0) {
        await tx.profile.createMany({
          data: createdUsers.map(({ id, username }) => ({
            ...profiles[username].profile,
            userId: id,
          })),
        });
      }

      const users = _.keyBy(
        await tx.user.findMany({
          where: { username: { in: demoUsers.map(({ username }) => username) } },
          select: { id: true, username: true, isActive: true, deletedAt: true, roleId: true },
        }),
        'username',
      );
      for (const { username, roleId } of demoUsers) {
        const user = users[username];
        if (!user || !user.isActive || user.deletedAt || user.roleId !== roleId) {
          throw new Error(
            `Portfolio seed requires an active account with its demo role: ${username}`,
          );
        }
      }
      return {
        cashierId: users.admin.id,
        customerIds: customerUsernames.map((username) => users[username].id),
      };
    });
  }

  private async seedUser() {
    const password = await argon2.hash('password');
    const roles = _.keyBy(await this.prisma.role.findMany(), 'name');
    const users = [
      this.factoryUser('developer', roles['Developer'].id, password),
      this.factoryUser('admin', roles['Admin'].id, password),
    ];
    for (let i = 1; i <= this.TOTAL_USER; i++) {
      users.push(this.factoryUser(`user${i}`, roles['User'].id, password));
    }
    await Promise.all(
      users.map(({ profile, ...user }) =>
        this.prisma.user.create({ data: { ...user, profile: { create: profile } } }),
      ),
    );

    console.info('✅ Seed Users');
  }

  private factoryUser(username: string, roleId: number, password: string) {
    const dateOfBirth = faker.date.between({ from: '1990-01-01', to: '2010-12-31' });
    const gender = _.sample([Gender.MALE, Gender.FEMALE])!;
    return {
      username,
      email: `${username}@example.com`,
      password,
      isActive: true,
      roleId,
      profile: {
        fullName: faker.person.fullName({ sex: gender === Gender.MALE ? 'male' : 'female' }),
        placeOfBirth: faker.location.city(),
        dateOfBirth,
        gender,
        age: calculateAge(dateOfBirth),
        phone: faker.phone.number(),
        address: faker.location.streetAddress(),
      },
    };
  }
}
