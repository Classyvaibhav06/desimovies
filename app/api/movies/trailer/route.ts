import { NextResponse } from "next/server";
import { getTrailerKeys } from "@/lib/tmdb";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = Number(searchParams.get("id"));
  const type = searchParams.get("type") === "tv" ? "tv" : "movie";

  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  }

  try {
    const keys = await getTrailerKeys(type, id);
    return NextResponse.json(
      { keys },
      { headers: { "Cache-Control": "private, max-age=86400" } },
    );
  } catch {
    // The banner simply keeps its picture.
    return NextResponse.json({ keys: [] });
  }
}
