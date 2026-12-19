import { z } from "zod";
import { json, parseBody, route } from "@/lib/api";
import { createUpload } from "@/lib/media/service";

const schema = z.object({
  filename: z.string().min(1).max(255),
  mimeType: z.string().max(100),
  size: z.number().int().positive(),
  prefix: z.enum(["uploads", "thumbnails", "frames"]).default("uploads"),
});

export const POST = route(async (req, { user }) => {
  const body = await parseBody(req, schema);
  return json(await createUpload(user.id, body));
});
