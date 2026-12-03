import { readFile } from "node:fs/promises";
import path from "node:path";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { hasFedExTrackerAccess } from "@/lib/fedexTrackerAuth";

export const dynamic = "force-dynamic";

const rateKey = "INVOICECOSTING:TECHRATES";
function costingKey() {
  const secret = process.env.FEDEX_TRACKER_SESSION_SECRET;
  if (!secret) throw new Error("Rate protection is unavailable.");
  return createHmac("sha256", secret).update(rateKey).digest();
}
function rateStorage() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const table = process.env.FEDEX_TRACKER_TABLE || "fedex_work_orders";
  if (!url || !key) throw new Error("Rate storage is unavailable.");
  return { endpoint: `${url}/rest/v1/${table}`, headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" } };
}

export async function GET(request: NextRequest) {
  if (!hasFedExTrackerAccess(request)) return NextResponse.redirect(new URL("/fedex-tracker", request.url));
  if (request.nextUrl.searchParams.has("costingRates")) {
    try {
      const { endpoint, headers } = rateStorage();
      const response = await fetch(`${endpoint}?tracking_number=eq.${encodeURIComponent(rateKey)}&select=data`, { headers, cache: "no-store" });
      if (!response.ok) throw new Error();
      const [row] = await response.json();
      let rates = {};
      if (row) {
        const [iv, tag, encrypted] = String(row.data.sealed).split(".").map(value => Buffer.from(value, "base64url"));
        const cipher = createDecipheriv("aes-256-gcm", costingKey(), iv);
        cipher.setAuthTag(tag);
        rates = JSON.parse(Buffer.concat([cipher.update(encrypted), cipher.final()]).toString("utf8"));
      }
      return NextResponse.json(rates, { headers: { "Cache-Control": "private, no-store" } });
    } catch {
      return NextResponse.json({ error: "Could not load technician rates." }, { status: 503 });
    }
  }
  const html = await readFile(path.join(process.cwd(), "app", "invoice-creator", "invoice-creator.html"), "utf8");
  return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!hasFedExTrackerAccess(request) || request.headers.get("origin") !== request.nextUrl.origin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { rates } = await request.json();
    const validRate = (rate: unknown) => typeof rate === "number" && Number.isFinite(rate) && rate > 0 && rate <= 1000;
    if (!rates || typeof rates !== "object" || Array.isArray(rates) || Object.entries(rates).length > 100 || Object.entries(rates).some(([name, entry]) => {
      if (!/^[\p{L}][\p{L} .’'-]{0,59}$/u.test(name)) return true;
      if (typeof entry === "number") return !validRate(entry);
      const profile = entry as { rate?: unknown; contractor?: unknown } | null;
      return !profile || !validRate(profile.rate) || typeof profile.contractor !== "boolean" || Object.keys(profile).some(key => !["rate","contractor"].includes(key));
    })) {
      return NextResponse.json({ error: "Enter valid hourly wages." }, { status: 400 });
    }
    const { endpoint, headers } = rateStorage();
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", costingKey(), iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(rates), "utf8"), cipher.final()]);
    const sealed = [iv, cipher.getAuthTag(), encrypted].map(value => value.toString("base64url")).join(".");
    const result = await fetch(`${endpoint}?on_conflict=tracking_number`, {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify([{ tracking_number: rateKey, data: { recordType: "internal-costing-rates", sealed }, updated_at: new Date().toISOString() }]),
    });
    if (!result.ok) throw new Error();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Could not save technician rates." }, { status: 503 });
  }
}
