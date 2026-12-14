import type { Context } from "@netlify/functions";
import { PERMISSIONS } from "../../../shared/types/index.js";
import { aiChatRequestSchema, uuidSchema } from "../../../shared/validators/index.js";
import { requireAuth, requirePermission } from "../middleware/auth.js";
import {
  deleteConversation,
  getConversationMessages,
  listUserConversations,
  runAiAssistantChat,
} from "../services/aiService.js";
import { parseJsonBody } from "../utils/http.js";
import { jsonSuccess } from "../utils/response.js";

export async function handleAiRoutes(
  req: Request,
  subPath: string,
  context?: Context
): Promise<Response | null> {
  const method = req.method.toUpperCase();

  if (subPath === "/ai/conversations" && method === "GET") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.AI_USE);
    const conversations = await listUserConversations(user.id);
    return jsonSuccess(conversations, 200, undefined, undefined, req);
  }

  const convMatch = subPath.match(/^\/ai\/conversations\/([^/]+)$/);
  if (convMatch) {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.AI_USE);
    const conversationId = uuidSchema.parse(convMatch[1]);

    if (method === "GET") {
      const result = await getConversationMessages(conversationId, user.id);
      return jsonSuccess(result, 200, undefined, undefined, req);
    }

    if (method === "DELETE") {
      const result = await deleteConversation(conversationId, user.id);
      return jsonSuccess(result, 200, undefined, undefined, req);
    }
  }

  if (subPath === "/ai/chat" && method === "POST") {
    const user = await requireAuth(req, context);
    requirePermission(user, PERMISSIONS.AI_USE);
    const body = aiChatRequestSchema.parse(await parseJsonBody(req));
    const reply = await runAiAssistantChat({
      user,
      message: body.message,
      conversationId: body.conversationId,
    });
    return jsonSuccess(reply, 200, undefined, undefined, req);
  }

  return null;
}
