import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const next = requestUrl.searchParams.get("next") ?? "/dashboard";

  if (code) {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);
    await supabase.auth.exchangeCodeForSession(code);
  }

  // "//other.site" also starts with "/", so compare the final origin instead
  const fallback = new URL("/dashboard", requestUrl.origin);
  const target = URL.canParse(next, requestUrl.origin) ? new URL(next, requestUrl.origin) : fallback;
  return NextResponse.redirect(target.origin === requestUrl.origin ? target : fallback);
}
