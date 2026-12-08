import { z } from 'zod';

export const LoginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, 'Enter your username.')
    .max(100, 'Username must be 100 characters or fewer.'),
  password: z
    .string()
    .min(1, 'Enter your password.')
    .max(100, 'Password must be 100 characters or fewer.'),
});

export type LoginInput = z.infer<typeof LoginSchema>;
