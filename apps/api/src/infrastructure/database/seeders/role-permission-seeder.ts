import { Seeder } from '@/domain/infrastructures/database.interface';
import permissionFactory from '@/infrastructure/database/factories/permission-factory';
import RoleFactory from '@/infrastructure/database/factories/role-factory';
import { Permission, PrismaClient } from '@/infrastructure/database/prisma/generated/client';
import _ from 'lodash';

export default class RolePermissionSeeder implements Seeder {
  constructor(private prisma: PrismaClient) {}

  async execute(): Promise<void> {
    const permissions = await this.seedPermission();
    await this.seedRole(permissions as Permission[]);
  }

  async executePortfolio(): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.permission.createMany({ data: permissionFactory, skipDuplicates: true });
      const permissions = await tx.permission.findMany({
        where: { name: { in: permissionFactory.map(({ name }) => name) } },
      });
      const roles = RoleFactory(permissions);
      const createdRoles = await tx.role.createManyAndReturn({
        data: roles.map(({ name }) => ({ name })),
        skipDuplicates: true,
      });
      const permissionsByRole = _.keyBy(roles, 'name');
      if (createdRoles.length > 0) {
        await tx.roleHasPermission.createMany({
          data: createdRoles.flatMap(({ id, name }) =>
            permissionsByRole[name].permissionIds!.map((permissionId) => ({
              permissionId,
              roleId: id,
            })),
          ),
        });
      }
    });
  }

  private async seedRole(permissions: Permission[]) {
    const roles = RoleFactory(permissions);
    await Promise.all(
      roles.map(async (role) =>
        this.prisma.role.create({ data: _.pick(role, 'name') }).then((result) =>
          this.prisma.roleHasPermission.createManyAndReturn({
            data: role.permissionIds!.map((permissionId) => ({ permissionId, roleId: result.id })),
          }),
        ),
      ),
    );
    console.info('✅ Seed Roles');
  }

  private async seedPermission() {
    const permission = await this.prisma.permission.createManyAndReturn({
      data: permissionFactory,
    });

    console.info('✅ Seed Permissions');
    return permission;
  }
}
