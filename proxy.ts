import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, TV_COOKIE_NAME, sha256Hex } from "@/lib/auth";

/**
 * 현황판(/tv)은 태블릿에 켜 두는 화면이라, 비밀번호 쿠키가 만료돼 로그인 창으로 바뀌면 곤란하다.
 * TV_KEY 를 설정해 두면 `/tv?key=<TV_KEY>` 로 한 번 열었을 때 /tv 에서만 쓰이는 쿠키를 1년간 심는다.
 * /tv 는 조회만 하는 화면이고 다른 경로는 여전히 비밀번호가 필요하다.
 */
async function tvAccess(request: NextRequest): Promise<NextResponse | null> {
  const tvKey = process.env.TV_KEY;
  if (!tvKey || request.nextUrl.pathname !== "/tv") return null;

  const expected = await sha256Hex(`tv:${tvKey}`);
  if (request.cookies.get(TV_COOKIE_NAME)?.value === expected) return NextResponse.next();

  if (request.nextUrl.searchParams.get("key") !== tvKey) return null;

  // 주소창에 키가 남지 않도록 키를 뺀 주소로 다시 보낸다.
  const clean = request.nextUrl.clone();
  clean.searchParams.delete("key");
  const res = NextResponse.redirect(clean);
  res.cookies.set(TV_COOKIE_NAME, expected, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
    path: "/tv",
  });
  return res;
}

export async function proxy(request: NextRequest) {
  const password = process.env.SITE_PASSWORD;
  if (!password) return NextResponse.next(); // 비밀번호 미설정 시 보호 비활성 (로컬 개발 편의)

  const expected = await sha256Hex(password);
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;

  if (token === expected) return NextResponse.next();

  const tv = await tvAccess(request);
  if (tv) return tv;

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("redirect", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!login|_next/static|_next/image|favicon.ico).*)"],
};
