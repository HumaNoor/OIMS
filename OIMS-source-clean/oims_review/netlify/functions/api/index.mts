import type { Config, Context } from "@netlify/functions";
import { routeApiRequest } from "./router.js";

export default async (req: Request, context: Context) => {
  return routeApiRequest(req, context);
};

export const config: Config = {
  path: "/api/*",
};
