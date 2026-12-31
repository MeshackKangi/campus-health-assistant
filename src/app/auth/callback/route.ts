import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const next = requestUrl.searchParams.get("next") ?? "/dashboard";

  // Google or Supabase refused, or the code was not accepted
  const failed = new URL("/login?problem=google", requestUrl.origin);
  if (!code) return NextResponse.redirect(failed);

  const supabase = createClient(await cookies());
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(failed);

  // "//other.site" also starts with "/", so compare the final origin instead
  const fallback = new URL("/dashboard", requestUrl.origin);
  const target = URL.canParse(next, requestUrl.origin) ? new URL(next, requestUrl.origin) : fallback;
  return NextResponse.redirect(target.origin === requestUrl.origin ? target : fallback);
}
