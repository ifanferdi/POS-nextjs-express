import { isString } from 'lodash';
import { EnumLike, z } from 'zod';

export const DateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Invalid date format (YYYY-MM-DD)' })
  .refine((val) => !isString(new Date(val).getTime()), { message: 'Invalid date value' });

export const StringSchema = z.string().trim();
export const Trimmed = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (typeof value === 'string' ? value.trim() : value), schema);
export const BooleanSchema = z.boolean();
export const NumberSchema = z.number();
export const DateSchema = z.union([DateStringSchema, z.date()]);
export const BasePagination = <T extends EnumLike>(columns: T) => {
  const SortFieldEnum = Trimmed(z.nativeEnum(columns));
  const SortDirectionEnum = Trimmed(z.enum(['asc', 'desc'])).optional();

  return z.object({
    page: NumberSchema.default(1).optional(),
    limit: z
      .union([z.literal(-1), NumberSchema.optional()])
      .default(10)
      .optional(),
    orderBy: z.array(z.object({ field: SortFieldEnum, direction: SortDirectionEnum })).optional(),
    columns: z.array(Trimmed(z.nativeEnum(columns))).optional(),
    search: StringSchema.optional(),
    ids: z.array(NumberSchema).optional(),
    notId: z.union([NumberSchema, z.array(NumberSchema)]).optional(),
  });
};

export const BaseFindById = z.object({ id: NumberSchema });

export const Username = StringSchema.min(1, 'Username cannot be empty.').min(3).max(255);
export const Password = StringSchema.min(1, 'Password cannot be empty.')
  .min(8, 'Password minimal 8 karakter.')
  .max(255);

export interface BaseFindById extends z.infer<typeof BaseFindById> {}
export type NumberSchema = z.infer<typeof NumberSchema>;
