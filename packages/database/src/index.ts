import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  twiggyPrisma?: PrismaClient;
};

export function createPrismaClient(databaseUrl?: string): PrismaClient {
  return new PrismaClient(
    databaseUrl
      ? {
          datasources: {
            db: { url: databaseUrl },
          },
        }
      : undefined,
  );
}

export function getPrismaClient(): PrismaClient {
  if (!globalForPrisma.twiggyPrisma) {
    globalForPrisma.twiggyPrisma = createPrismaClient();
  }
  return globalForPrisma.twiggyPrisma;
}

export async function disconnectPrisma(): Promise<void> {
  if (globalForPrisma.twiggyPrisma) {
    await globalForPrisma.twiggyPrisma.$disconnect();
    globalForPrisma.twiggyPrisma = undefined;
  }
}

export { PrismaClient, Prisma } from "@prisma/client";
export type {
  User,
  UserProfile,
  Address,
  Session,
  MCPToken,
  Restaurant,
  Dish,
  Allergen,
  DishAllergen,
  Cart,
  CartItem,
  Order,
  OrderItem,
  OrderConfirmation,
  OrderStatusHistory,
  Conversation,
  Message,
  ToolExecution,
  UserPreference,
  EvaluationIntent,
  EvaluationRun,
  EvaluationResult,
  GroupCart,
  GroupCartMember,
  GroupCartItem,
} from "@prisma/client";
