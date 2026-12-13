import { model, Schema, type InferSchemaType } from 'mongoose';

export const USER_ROLES = ['user', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    // The unique index is the real guarantee against duplicates: an application-level
    // "does it exist?" check cannot stop two simultaneous registrations.
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    // Excluded from query results unless explicitly selected.
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, required: true, default: 'user' },
  },
  { timestamps: true },
);

export type User = InferSchemaType<typeof userSchema>;

export const UserModel = model('User', userSchema);
