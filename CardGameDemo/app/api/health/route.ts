import { withDatabase } from "../../../lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return withDatabase((database) => {
    database.prepare("SELECT count(*) FROM sqlite_schema").get();
    return Response.json({ status: "ok", database: "sqlite" });
  });
}
