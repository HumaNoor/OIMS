import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "../../../src/db/index.js";
import { roles, systemSettings, users } from "../../../src/db/schema/index.js";
import type { RoleName } from "../../../shared/types/index.js";
import { ConflictError, NotFoundError, ValidationError } from "../utils/errors.js";
import { hashPassword, verifyPassword } from "../utils/crypto.js";
import { recordActivity } from "./auditService.js";

export async function listUsers() {
  const db = getDb();
  return db
    .select({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      roleId: users.roleId,
      roleName: roles.name,
      isActive: users.isActive,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .orderBy(desc(users.createdAt));
}

export async function listRoles() {
  const db = getDb();
  return db.select().from(roles).orderBy(asc(roles.name));
}

export async function createUser(
  input: {
    fullName: string;
    email: string;
    password: string;
    roleName: RoleName;
    isActive?: boolean;
  },
  actorUserId: string
) {
  const db = getDb();
  const [role] = await db
    .select()
    .from(roles)
    .where(eq(roles.name, input.roleName))
    .limit(1);

  if (!role) {
    throw new NotFoundError(`Role '${input.roleName}' not found`);
  }

  const passwordHash = await hashPassword(input.password);

  const [created] = await db
    .insert(users)
    .values({
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      passwordHash,
      roleId: role.id,
      isActive: input.isActive ?? true,
    })
    .returning({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      roleId: users.roleId,
      isActive: users.isActive,
      createdAt: users.createdAt,
    });

  await recordActivity(db, {
    userId: actorUserId,
    action: "USER_CREATED",
    entityType: "user",
    entityId: created.id,
    details: { email: created.email, roleName: input.roleName },
  });

  return { ...created, roleName: role.name };
}

export async function updateUser(
  targetUserId: string,
  input: {
    fullName?: string;
    roleName?: RoleName;
    isActive?: boolean;
    password?: string;
  },
  actorUserId: string
) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);

  if (!existing) {
    throw new NotFoundError("User not found");
  }

  if (targetUserId === actorUserId && input.isActive === false) {
    throw new ConflictError("You cannot deactivate your own active administrator account");
  }

  const updateValues: Partial<typeof users.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.fullName !== undefined) updateValues.fullName = input.fullName;
  if (input.isActive !== undefined) updateValues.isActive = input.isActive;
  if (input.password !== undefined) {
    updateValues.passwordHash = await hashPassword(input.password);
  }
  if (input.roleName !== undefined) {
    const [role] = await db
      .select()
      .from(roles)
      .where(eq(roles.name, input.roleName))
      .limit(1);
    if (!role) throw new NotFoundError(`Role '${input.roleName}' not found`);
    updateValues.roleId = role.id;
  }

  const [updated] = await db
    .update(users)
    .set(updateValues)
    .where(eq(users.id, targetUserId))
    .returning({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      roleId: users.roleId,
      isActive: users.isActive,
      updatedAt: users.updatedAt,
    });

  await recordActivity(db, {
    userId: actorUserId,
    action: "USER_UPDATED",
    entityType: "user",
    entityId: targetUserId,
    details: {
      fullName: input.fullName,
      roleName: input.roleName,
      isActive: input.isActive,
      passwordChanged: Boolean(input.password),
    },
  });

  return updated;
}

export async function updateOwnProfile(
  userId: string,
  input: {
    fullName: string;
    currentPassword?: string;
    newPassword?: string;
  }
) {
  const db = getDb();
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) throw new NotFoundError("User not found");

  const updates: Partial<typeof users.$inferInsert> = {
    fullName: input.fullName,
    updatedAt: new Date(),
  };

  if (input.newPassword) {
    if (!input.currentPassword) {
      throw new ValidationError("Current password is required to set a new password");
    }
    const valid = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!valid) {
      throw new ValidationError("Current password is incorrect");
    }
    updates.passwordHash = await hashPassword(input.newPassword);
  }

  const [updated] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, userId))
    .returning({
      id: users.id,
      fullName: users.fullName,
      email: users.email,
      roleId: users.roleId,
      isActive: users.isActive,
    });

  await recordActivity(db, {
    userId,
    action: "PROFILE_UPDATED",
    entityType: "user",
    entityId: userId,
    details: { passwordChanged: Boolean(input.newPassword) },
  });

  return updated;
}

export async function getSystemSettings() {
  const db = getDb();
  const [settings] = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.id, 1))
    .limit(1);

  if (!settings) {
    const [created] = await db
      .insert(systemSettings)
      .values({ id: 1 })
      .onConflictDoNothing()
      .returning();
    if (created) return created;
    const [retry] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.id, 1))
      .limit(1);
    return retry;
  }

  return settings;
}

export async function updateSystemSettings(
  input: {
    companyName: string;
    currencyCode: string;
    defaultTaxRate: number;
    defaultLowStockThreshold: number;
  },
  userId: string
) {
  const db = getDb();
  await getSystemSettings();

  const [updated] = await db
    .update(systemSettings)
    .set({
      companyName: input.companyName,
      currencyCode: input.currencyCode.toUpperCase(),
      defaultTaxRate: input.defaultTaxRate.toFixed(4),
      defaultLowStockThreshold: input.defaultLowStockThreshold,
      updatedByUserId: userId,
      updatedAt: new Date(),
    })
    .where(eq(systemSettings.id, 1))
    .returning();

  await recordActivity(db, {
    userId,
    action: "SETTINGS_UPDATED",
    entityType: "settings",
    details: input,
  });

  return updated;
}
