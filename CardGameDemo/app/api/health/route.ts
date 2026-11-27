import { openDatabase } from "../../../lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const database = openDatabase();

  try {
    database.prepare("SELECT count(*) FROM sqlite_schema").get();
    return Response.json({ status: "ok", database: "sqlite" });
  } finally {
    database.close();
  }
}
