import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "Custom song orders are no longer available." },
    { status: 410 },
  );
}
