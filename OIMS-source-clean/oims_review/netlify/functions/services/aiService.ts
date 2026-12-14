import { GoogleGenAI, Type, type FunctionDeclaration } from "@google/genai";
import OpenAI from "openai";
import { and, asc, desc, eq, gte, ilike, lte, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../../../src/db/index.js";
import {
  categories,
  chatConversations,
  chatMessages,
  customers,
  inventory,
  orderDetails,
  orders,
  products,
  stockMovements,
  suppliers,
} from "../../../src/db/schema/index.js";
import {
  ORDER_STATUSES,
  PERMISSIONS,
  type AuthUser,
} from "../../../shared/types/index.js";
import { getEnv } from "../utils/env.js";
import {
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
} from "../utils/errors.js";

export interface ExecutedToolTrace {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
}

const toolSchemas = {
  get_inventory_summary: z.object({}),
  list_low_stock_products: z.object({
    limit: z.number().int().min(1).max(50).optional().default(20),
  }),
  get_sales_summary: z.object({
    period: z
      .enum(["today", "this_month", "last_month", "month_comparison", "all_time"])
      .default("today"),
  }),
  list_orders_by_status: z.object({
    status: z.enum(ORDER_STATUSES).default("Pending"),
    limit: z.number().int().min(1).max(30).optional().default(15),
  }),
  get_top_selling_products: z.object({
    limit: z.number().int().min(1).max(20).optional().default(10),
  }),
  get_top_customers: z.object({
    limit: z.number().int().min(1).max(20).optional().default(10),
  }),
  search_products: z.object({
    query: z.string().trim().min(1).max(100),
    limit: z.number().int().min(1).max(20).optional().default(10),
  }),
  get_recent_stock_movements: z.object({
    limit: z.number().int().min(1).max(25).optional().default(10),
  }),
};

function hasPerm(user: AuthUser, perm: string): boolean {
  return user.permissions.includes(perm as AuthUser["permissions"][number]);
}

export async function executeAiDatabaseTool(
  toolName: string,
  rawArgs: unknown,
  user: AuthUser
): Promise<{ ok: boolean; data: unknown; summary: string }> {
  const db = getDb();

  switch (toolName) {
    case "get_inventory_summary": {
      if (!hasPerm(user, PERMISSIONS.INVENTORY_READ)) {
        return {
          ok: false,
          data: { error: "Permission denied for inventory summary" },
          summary: "Permission denied",
        };
      }
      toolSchemas.get_inventory_summary.parse(rawArgs ?? {});
      const includeValuation = hasPerm(user, PERMISSIONS.REPORTS_FINANCIAL);

      const [row] = await db
        .select({
          totalActiveProducts: sql<number>`count(*)::int`,
          totalUnitsAvailable: sql<number>`coalesce(sum(${inventory.quantityAvailable}), 0)::int`,
          lowStockCount: sql<number>`count(*) filter (where ${inventory.quantityAvailable} <= ${inventory.minimumStockLevel})::int`,
          outOfStockCount: sql<number>`count(*) filter (where ${inventory.quantityAvailable} = 0)::int`,
          totalInventoryValue: sql<string>`coalesce(sum(${inventory.quantityAvailable} * ${products.unitPrice}), 0)::numeric(12,2)::text`,
        })
        .from(inventory)
        .innerJoin(products, eq(inventory.productId, products.id))
        .where(eq(products.isActive, true));

      const result = {
        totalActiveProducts: row?.totalActiveProducts ?? 0,
        totalUnitsAvailable: row?.totalUnitsAvailable ?? 0,
        lowStockCount: row?.lowStockCount ?? 0,
        outOfStockCount: row?.outOfStockCount ?? 0,
        ...(includeValuation
          ? { totalInventoryValueUsd: row?.totalInventoryValue ?? "0.00" }
          : { totalInventoryValueUsd: "restricted_for_role" }),
      };

      return {
        ok: true,
        data: result,
        summary: `Active products: ${result.totalActiveProducts}, units: ${result.totalUnitsAvailable}, low stock: ${result.lowStockCount}`,
      };
    }

    case "list_low_stock_products": {
      if (!hasPerm(user, PERMISSIONS.INVENTORY_READ)) {
        return {
          ok: false,
          data: { error: "Permission denied for inventory data" },
          summary: "Permission denied",
        };
      }
      const { limit } = toolSchemas.list_low_stock_products.parse(rawArgs ?? {});
      const rows = await db
        .select({
          name: products.name,
          sku: products.sku,
          quantityAvailable: inventory.quantityAvailable,
          minimumStockLevel: inventory.minimumStockLevel,
          supplierName: suppliers.name,
        })
        .from(inventory)
        .innerJoin(products, eq(inventory.productId, products.id))
        .innerJoin(suppliers, eq(products.supplierId, suppliers.id))
        .where(
          and(
            eq(products.isActive, true),
            lte(inventory.quantityAvailable, inventory.minimumStockLevel)
          )
        )
        .orderBy(asc(inventory.quantityAvailable))
        .limit(limit);

      return {
        ok: true,
        data: { count: rows.length, items: rows },
        summary: `Found ${rows.length} low-stock product(s)`,
      };
    }

    case "get_sales_summary": {
      if (!hasPerm(user, PERMISSIONS.ORDERS_READ)) {
        return {
          ok: false,
          data: { error: "Permission denied for order/sales data" },
          summary: "Permission denied",
        };
      }
      const { period } = toolSchemas.get_sales_summary.parse(rawArgs ?? {});
      const now = new Date();

      const queryWindow = async (start?: Date, end?: Date) => {
        const conds = [];
        if (start) conds.push(gte(orders.createdAt, start));
        if (end) conds.push(lte(orders.createdAt, end));
        const where = conds.length > 0 ? and(...conds) : undefined;
        const [stats] = await db
          .select({
            totalOrders: sql<number>`count(*)::int`,
            activeOrders: sql<number>`count(*) filter (where ${orders.status} <> 'Cancelled')::int`,
            cancelledOrders: sql<number>`count(*) filter (where ${orders.status} = 'Cancelled')::int`,
            revenueUsd: sql<string>`coalesce(sum(${orders.totalAmount}) filter (where ${orders.status} <> 'Cancelled'), 0)::numeric(12,2)::text`,
          })
          .from(orders)
          .where(where);
        return stats;
      };

      const startOfToday = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0)
      );
      const startOfThisMonth = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0)
      );
      const startOfLastMonth = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 0, 0, 0)
      );
      const endOfLastMonth = new Date(startOfThisMonth.getTime() - 1);

      if (period === "today") {
        const stats = await queryWindow(startOfToday, now);
        return {
          ok: true,
          data: { period: "today_utc", ...stats },
          summary: `Today: ${stats.totalOrders} orders, $${stats.revenueUsd} revenue`,
        };
      }
      if (period === "this_month") {
        const stats = await queryWindow(startOfThisMonth, now);
        return {
          ok: true,
          data: { period: "this_month", ...stats },
          summary: `This month: ${stats.totalOrders} orders, $${stats.revenueUsd} revenue`,
        };
      }
      if (period === "last_month") {
        const stats = await queryWindow(startOfLastMonth, endOfLastMonth);
        return {
          ok: true,
          data: { period: "last_month", ...stats },
          summary: `Last month: ${stats.totalOrders} orders, $${stats.revenueUsd} revenue`,
        };
      }
      if (period === "month_comparison") {
        const [thisMonth, lastMonth] = await Promise.all([
          queryWindow(startOfThisMonth, now),
          queryWindow(startOfLastMonth, endOfLastMonth),
        ]);
        const thisRev = Number(thisMonth.revenueUsd);
        const lastRev = Number(lastMonth.revenueUsd);
        const changePct =
          lastRev > 0 ? Number((((thisRev - lastRev) / lastRev) * 100).toFixed(2)) : null;
        return {
          ok: true,
          data: {
            thisMonth,
            lastMonth,
            revenueDifferenceUsd: (thisRev - lastRev).toFixed(2),
            percentageChange: changePct,
          },
          summary: `This month $${thisMonth.revenueUsd} vs last month $${lastMonth.revenueUsd}`,
        };
      }

      const allTime = await queryWindow();
      return {
        ok: true,
        data: { period: "all_time", ...allTime },
        summary: `All time: ${allTime.totalOrders} orders, $${allTime.revenueUsd}`,
      };
    }

    case "list_orders_by_status": {
      if (!hasPerm(user, PERMISSIONS.ORDERS_READ)) {
        return {
          ok: false,
          data: { error: "Permission denied for orders" },
          summary: "Permission denied",
        };
      }
      const { status, limit } = toolSchemas.list_orders_by_status.parse(
        rawArgs ?? {}
      );
      const rows = await db
        .select({
          orderNumber: orders.orderNumber,
          customerName: customers.fullName,
          status: orders.status,
          totalAmountUsd: orders.totalAmount,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .innerJoin(customers, eq(orders.customerId, customers.id))
        .where(eq(orders.status, status))
        .orderBy(desc(orders.createdAt))
        .limit(limit);

      return {
        ok: true,
        data: { status, count: rows.length, orders: rows },
        summary: `Found ${rows.length} ${status} order(s)`,
      };
    }

    case "get_top_selling_products": {
      if (
        !hasPerm(user, PERMISSIONS.ORDERS_READ) ||
        !hasPerm(user, PERMISSIONS.PRODUCTS_READ)
      ) {
        return {
          ok: false,
          data: { error: "Permission denied for sales/product analytics" },
          summary: "Permission denied",
        };
      }
      const { limit } = toolSchemas.get_top_selling_products.parse(rawArgs ?? {});
      const rows = await db
        .select({
          name: products.name,
          sku: products.sku,
          unitsSold: sql<number>`coalesce(sum(${orderDetails.quantity}), 0)::int`,
          revenueUsd: sql<string>`coalesce(sum(${orderDetails.lineTotal}), 0)::numeric(12,2)::text`,
        })
        .from(orderDetails)
        .innerJoin(orders, eq(orderDetails.orderId, orders.id))
        .innerJoin(products, eq(orderDetails.productId, products.id))
        .where(ne(orders.status, "Cancelled"))
        .groupBy(products.id, products.name, products.sku)
        .orderBy(desc(sql`coalesce(sum(${orderDetails.quantity}), 0)`))
        .limit(limit);

      return {
        ok: true,
        data: { count: rows.length, products: rows },
        summary: `Retrieved top ${rows.length} selling product(s)`,
      };
    }

    case "get_top_customers": {
      if (
        !hasPerm(user, PERMISSIONS.CUSTOMERS_READ) ||
        !hasPerm(user, PERMISSIONS.ORDERS_READ)
      ) {
        return {
          ok: false,
          data: { error: "Permission denied for customer analytics" },
          summary: "Permission denied",
        };
      }
      const { limit } = toolSchemas.get_top_customers.parse(rawArgs ?? {});
      const rows = await db
        .select({
          fullName: customers.fullName,
          email: customers.email,
          orderCount: sql<number>`count(${orders.id})::int`,
          totalSpentUsd: sql<string>`coalesce(sum(${orders.totalAmount}), 0)::numeric(12,2)::text`,
        })
        .from(customers)
        .innerJoin(orders, eq(customers.id, orders.customerId))
        .where(ne(orders.status, "Cancelled"))
        .groupBy(customers.id, customers.fullName, customers.email)
        .orderBy(desc(sql`count(${orders.id})`), desc(sql`sum(${orders.totalAmount})`))
        .limit(limit);

      return {
        ok: true,
        data: { count: rows.length, customers: rows },
        summary: `Retrieved top ${rows.length} customer(s)`,
      };
    }

    case "search_products": {
      if (!hasPerm(user, PERMISSIONS.PRODUCTS_READ)) {
        return {
          ok: false,
          data: { error: "Permission denied for product search" },
          summary: "Permission denied",
        };
      }
      const { query, limit } = toolSchemas.search_products.parse(rawArgs ?? {});
      const q = `%${query}%`;
      const rows = await db
        .select({
          name: products.name,
          sku: products.sku,
          category: categories.name,
          supplier: suppliers.name,
          unitPriceUsd: products.unitPrice,
          quantityAvailable: inventory.quantityAvailable,
          minimumStockLevel: inventory.minimumStockLevel,
        })
        .from(products)
        .innerJoin(categories, eq(products.categoryId, categories.id))
        .innerJoin(suppliers, eq(products.supplierId, suppliers.id))
        .innerJoin(inventory, eq(products.id, inventory.productId))
        .where(
          and(
            eq(products.isActive, true),
            or(ilike(products.name, q), ilike(products.sku, q))!
          )
        )
        .limit(limit);

      return {
        ok: true,
        data: { query, count: rows.length, products: rows },
        summary: `Found ${rows.length} product(s) matching '${query}'`,
      };
    }

    case "get_recent_stock_movements": {
      if (!hasPerm(user, PERMISSIONS.INVENTORY_READ)) {
        return {
          ok: false,
          data: { error: "Permission denied for stock movements" },
          summary: "Permission denied",
        };
      }
      const { limit } = toolSchemas.get_recent_stock_movements.parse(rawArgs ?? {});
      const rows = await db
        .select({
          productName: products.name,
          sku: products.sku,
          movementType: stockMovements.movementType,
          quantity: stockMovements.quantity,
          previousQuantity: stockMovements.previousQuantity,
          newQuantity: stockMovements.newQuantity,
          reason: stockMovements.reason,
          createdAt: stockMovements.createdAt,
        })
        .from(stockMovements)
        .innerJoin(products, eq(stockMovements.productId, products.id))
        .orderBy(desc(stockMovements.createdAt))
        .limit(limit);

      return {
        ok: true,
        data: { count: rows.length, movements: rows },
        summary: `Retrieved ${rows.length} recent stock movement(s)`,
      };
    }

    default:
      return {
        ok: false,
        data: { error: `Unknown tool: ${toolName}` },
        summary: "Unknown tool",
      };
  }
}

const GEMINI_TOOLS: FunctionDeclaration[] = [
  {
    name: "get_inventory_summary",
    description:
      "Get overall inventory metrics: total active products, total units on hand, low stock count, out of stock count, and total inventory value.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "list_low_stock_products",
    description:
      "List products whose available quantity is at or below their minimum stock threshold and need restocking.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER, description: "Max items to return (1-50)" },
      },
    },
  },
  {
    name: "get_sales_summary",
    description:
      "Get order counts and revenue for today, this_month, last_month, month_comparison, or all_time.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: {
          type: Type.STRING,
          description:
            "One of: today, this_month, last_month, month_comparison, all_time",
        },
      },
      required: ["period"],
    },
  },
  {
    name: "list_orders_by_status",
    description:
      "List orders filtered by status (Pending, Processing, Shipped, Delivered, Cancelled).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: { type: Type.STRING },
        limit: { type: Type.INTEGER },
      },
      required: ["status"],
    },
  },
  {
    name: "get_top_selling_products",
    description: "Get best-selling products ranked by units sold and revenue.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER },
      },
    },
  },
  {
    name: "get_top_customers",
    description: "Get customers who placed the most orders and their total spend.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER },
      },
    },
  },
  {
    name: "search_products",
    description: "Search products by name or SKU to inspect stock and price.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
        limit: { type: Type.INTEGER },
      },
      required: ["query"],
    },
  },
  {
    name: "get_recent_stock_movements",
    description: "Retrieve recent inventory adjustments, restocks, and order stock deductions.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER },
      },
    },
  },
];

function buildSystemInstruction(user: AuthUser): string {
  return [
    "You are OIMS AI Assistant, an enterprise business intelligence assistant embedded inside the Order and Inventory Management System (OIMS).",
    `Authenticated user: ${user.fullName} (Role: ${user.roleName}).`,
    "Rules:",
    "1. ALWAYS use the provided database tools to retrieve live facts before answering business questions. NEVER fabricate numbers, products, orders, or customers.",
    "2. Clearly distinguish between a genuine zero value returned by the database (e.g., 0 orders today) and missing permissions or unavailable data.",
    "3. If a tool returns Permission denied, politely explain that the user's current role does not permit viewing that dataset.",
    "4. Format answers clearly using concise bullet points or compact tables with currency formatted as USD ($) unless specified otherwise.",
    "5. Offer helpful, relevant follow-up suggestions based on the real data observed.",
  ].join("\n");
}

export async function listUserConversations(userId: string) {
  const db = getDb();
  return db
    .select()
    .from(chatConversations)
    .where(eq(chatConversations.userId, userId))
    .orderBy(desc(chatConversations.updatedAt))
    .limit(30);
}

export async function getConversationMessages(conversationId: string, userId: string) {
  const db = getDb();
  const [conv] = await db
    .select()
    .from(chatConversations)
    .where(eq(chatConversations.id, conversationId))
    .limit(1);

  if (!conv) throw new NotFoundError("Conversation not found");
  if (conv.userId !== userId) throw new ForbiddenError("Access denied to conversation");

  const messages = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.conversationId, conversationId))
    .orderBy(asc(chatMessages.createdAt));

  return { conversation: conv, messages };
}

export async function deleteConversation(conversationId: string, userId: string) {
  const db = getDb();
  const [conv] = await db
    .select()
    .from(chatConversations)
    .where(eq(chatConversations.id, conversationId))
    .limit(1);
  if (!conv) throw new NotFoundError("Conversation not found");
  if (conv.userId !== userId) throw new ForbiddenError("Access denied to conversation");

  await db.delete(chatConversations).where(eq(chatConversations.id, conversationId));
  return { deleted: true };
}

export async function runAiAssistantChat(params: {
  user: AuthUser;
  message: string;
  conversationId?: string;
}) {
  const db = getDb();
  const aiApiKey =
    getEnv("AI_API_KEY") || getEnv("GEMINI_API_KEY") || getEnv("OPENAI_API_KEY");
  const aiModel = getEnv("AI_MODEL") || "gemini-2.5-flash";

  if (!aiApiKey) {
    throw new ServiceUnavailableError(
      "AI_API_KEY is not configured on the server. Configure AI_API_KEY and AI_MODEL in your environment variables."
    );
  }

  let conversationId = params.conversationId;
  if (conversationId) {
    const [existing] = await db
      .select()
      .from(chatConversations)
      .where(eq(chatConversations.id, conversationId))
      .limit(1);
    if (!existing) throw new NotFoundError("Conversation not found");
    if (existing.userId !== params.user.id) {
      throw new ForbiddenError("Access denied to conversation");
    }
  } else {
    const title = params.message.slice(0, 65) + (params.message.length > 65 ? "..." : "");
    const [created] = await db
      .insert(chatConversations)
      .values({ userId: params.user.id, title })
      .returning();
    conversationId = created.id;
  }

  // Load recent conversation history for context
  const historyRows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.conversationId, conversationId))
    .orderBy(asc(chatMessages.createdAt))
    .limit(20);

  // Persist user message
  await db.insert(chatMessages).values({
    conversationId,
    role: "user",
    content: params.message,
  });

  const toolTraces: ExecutedToolTrace[] = [];
  let assistantText = "";

  const useGemini =
    aiModel.toLowerCase().includes("gemini") ||
    aiApiKey.startsWith("AIza") ||
    aiApiKey.startsWith("AQ.");

  if (useGemini) {
    const ai = new GoogleGenAI({ apiKey: aiApiKey });
    const contents: Array<{
      role: "user" | "model";
      parts: Array<Record<string, unknown>>;
    }> = historyRows
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.content }],
      }));

    contents.push({ role: "user", parts: [{ text: params.message }] });

    for (let step = 0; step < 5; step++) {
      const response = await ai.models.generateContent({
        model: aiModel,
        contents: contents as never,
        config: {
          systemInstruction: buildSystemInstruction(params.user),
          tools: [{ functionDeclarations: GEMINI_TOOLS }],
          temperature: 0.2,
        },
      });

      const functionCalls = response.functionCalls;
      if (!functionCalls || functionCalls.length === 0) {
        assistantText = response.text?.trim() || "I could not generate a response.";
        break;
      }

      const modelParts = response.candidates?.[0]?.content?.parts ?? [];
      contents.push({ role: "model", parts: modelParts as Record<string, unknown>[] });

      const responseParts: Array<Record<string, unknown>> = [];
      for (const call of functionCalls) {
        const callName = call.name ?? "unknown";
        const callArgs = (call.args ?? {}) as Record<string, unknown>;
        const result = await executeAiDatabaseTool(callName, callArgs, params.user);
        toolTraces.push({
          tool: callName,
          args: callArgs,
          ok: result.ok,
          summary: result.summary,
        });
        responseParts.push({
          functionResponse: {
            name: callName,
            response: result.data as Record<string, unknown>,
          },
        });
      }

      contents.push({ role: "user", parts: responseParts });
    }
  } else {
    const client = new OpenAI({ apiKey: aiApiKey });
    const openAiTools: OpenAI.Chat.Completions.ChatCompletionTool[] = GEMINI_TOOLS.map(
      (t) => ({
        type: "function",
        function: {
          name: t.name!,
          description: t.description ?? "",
          parameters: {
            type: "object",
            properties: Object.fromEntries(
              Object.entries(t.parameters?.properties ?? {}).map(([k, v]) => [
                k,
                {
                  type: v.type === Type.INTEGER ? "integer" : "string",
                  description: v.description,
                },
              ])
            ),
            required: t.parameters?.required ?? [],
          },
        },
      })
    );

    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: "system", content: buildSystemInstruction(params.user) },
      ...historyRows
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        })),
      { role: "user", content: params.message },
    ];

    for (let step = 0; step < 5; step++) {
      const completion = await client.chat.completions.create({
        model: aiModel,
        messages,
        tools: openAiTools,
        temperature: 0.2,
      });

      const msg = completion.choices[0]?.message;
      if (!msg) {
        assistantText = "No response received from AI model.";
        break;
      }

      if (!msg.tool_calls || msg.tool_calls.length === 0) {
        assistantText = msg.content?.trim() || "I could not generate a response.";
        break;
      }

      messages.push(msg);

      for (const tc of msg.tool_calls) {
        const fnName = tc.function.name;
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          parsedArgs = {};
        }
        const result = await executeAiDatabaseTool(fnName, parsedArgs, params.user);
        toolTraces.push({
          tool: fnName,
          args: parsedArgs,
          ok: result.ok,
          summary: result.summary,
        });
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(result.data),
        });
      }
    }
  }

  if (!assistantText) {
    assistantText =
      "I retrieved the database records but reached the tool-call step limit before summarizing. Please try asking a more specific question.";
  }

  const [savedReply] = await db
    .insert(chatMessages)
    .values({
      conversationId,
      role: "assistant",
      content: assistantText,
      toolCalls: toolTraces,
    })
    .returning();

  await db
    .update(chatConversations)
    .set({ updatedAt: new Date() })
    .where(eq(chatConversations.id, conversationId));

  return {
    conversationId,
    message: savedReply,
    toolTraces,
  };
}
