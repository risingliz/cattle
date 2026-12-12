"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export interface TvSlide {
  key: string;
  title: string;
  node: ReactNode;
}

/** 화면 한 장을 보여주는 시간 */
const SLIDE_MS = 30_000;
/** 서버에서 데이터를 새로 받아오는 간격 */
const REFRESH_MS = 10 * 60_000;
/** 탭해서 멈춘 뒤 이 시간이 지나면 다시 돌아간다 (실수로 멈춰 둔 채 두는 일 방지) */
const AUTO_RESUME_MS = 3 * 60_000;
/** 데이터가 이보다 오래되면 "업데이트 n분 전"을 띄운다 */
const STALE_MS = 15 * 60_000;
/** 밤에는 화면을 어둡게 (기기 시간 기준) */
const NIGHT_FROM_HOUR = 21;
const NIGHT_TO_HOUR = 5;

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, 10_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** 태블릿 화면이 저절로 꺼지지 않게 한다. 지원하지 않는 브라우저에서는 조용히 넘어간다. */
function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const request = async () => {
      try {
        lock = await navigator.wakeLock.request("screen");
        if (cancelled) await lock.release();
      } catch {
        // 배터리 절약 모드 등으로 거절될 수 있다. 화면이 꺼질 뿐 다른 동작에는 지장이 없다.
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void request();
    };
    void request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => {});
    };
  }, []);
}

// 사파리(아이패드)는 아직 webkit 접두어 API만 있다
type FsDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type FsElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

function isFullscreenNow(): boolean {
  const d = document as FsDocument;
  return Boolean(d.fullscreenElement ?? d.webkitFullscreenElement);
}

async function enterFullscreen() {
  const el = document.documentElement as FsElement;
  if (el.requestFullscreen) await el.requestFullscreen();
  else await el.webkitRequestFullscreen?.();
}

async function exitFullscreen() {
  if (!isFullscreenNow()) return;
  const d = document as FsDocument;
  if (d.exitFullscreen) await d.exitFullscreen();
  else await d.webkitExitFullscreen?.();
}

/** 전체화면 상태. 브라우저가 지원하지 않으면 supported=false (아이폰 사파리 등) */
function useFullscreen() {
  const [state, setState] = useState({ supported: false, active: false });
  useEffect(() => {
    const d = document as FsDocument;
    const update = () =>
      setState({ supported: Boolean(d.fullscreenEnabled ?? d.webkitFullscreenEnabled), active: isFullscreenNow() });
    update();
    document.addEventListener("fullscreenchange", update);
    document.addEventListener("webkitfullscreenchange", update);
    return () => {
      document.removeEventListener("fullscreenchange", update);
      document.removeEventListener("webkitfullscreenchange", update);
    };
  }, []);
  return state;
}

export function TvRotator({
  slides,
  generatedAt,
  autoFullscreen = false,
}: {
  slides: TvSlide[];
  generatedAt: string;
  /** 메뉴의 "대시보드 표시"로 들어오면 바로 전체화면을 시도한다 */
  autoFullscreen?: boolean;
}) {
  const router = useRouter();
  const now = useClock();
  const fullscreen = useFullscreen();
  useWakeLock();

  useEffect(() => {
    // 메뉴를 누른 직후라 브라우저가 사용자 동작으로 인정하면 바로 전체화면이 된다.
    // 거절되면 화면 위 "전체화면" 버튼으로 들어가면 된다.
    if (autoFullscreen) enterFullscreen()?.catch(() => {});
  }, [autoFullscreen]);

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  // 슬라이드가 바뀔 때마다 진행 막대 애니메이션을 처음부터 다시 그리기 위한 값
  const [cycle, setCycle] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const count = slides.length;
  const current = Math.min(index, count - 1);

  const go = useCallback(
    (delta: number) => {
      setIndex((i) => (((i + delta) % count) + count) % count);
      setCycle((c) => c + 1);
    },
    [count]
  );

  useEffect(() => {
    if (paused || count <= 1) return;
    const id = setTimeout(() => go(1), SLIDE_MS);
    return () => clearTimeout(id);
  }, [paused, count, go, cycle]);

  useEffect(() => {
    if (!paused) return;
    const id = setTimeout(() => setPaused(false), AUTO_RESUME_MS);
    return () => clearTimeout(id);
  }, [paused]);

  useEffect(() => {
    const id = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(id);
  }, [router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === " ") setPaused((p) => !p);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const hour = now?.getHours();
  const night = hour != null && (hour >= NIGHT_FROM_HOUR || hour < NIGHT_TO_HOUR);
  const staleMs = now ? now.getTime() - new Date(generatedAt).getTime() : 0;
  const stale = staleMs > STALE_MS;

  return (
    <div
      className="fixed inset-0 z-50 flex cursor-default flex-col overflow-hidden bg-neutral-950 text-white select-none"
      style={{ filter: night ? "brightness(0.45)" : undefined }}
      onClick={() => setPaused((p) => !p)}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        const start = touchStartX.current;
        touchStartX.current = null;
        if (start == null) return;
        const dx = e.changedTouches[0].clientX - start;
        if (Math.abs(dx) > 60) {
          e.preventDefault(); // 밀기 동작이 탭(멈춤)으로도 처리되지 않게
          go(dx < 0 ? 1 : -1);
        }
      }}
    >
      <header className="flex items-baseline justify-between px-[4vw] pt-[3vh]">
        <h1 className="text-[4.2vh] font-semibold text-white/90">{slides[current]?.title}</h1>
        <div className="flex items-baseline gap-[2vw] text-[3.4vh] text-white/60 tabular-nums">
          {paused && (
            <span className="rounded-md bg-white/15 px-[1vw] py-[0.3vh] text-[2.4vh] text-white/90">
              일시정지 · 다시 누르면 넘어감
            </span>
          )}
          {stale && (
            <span className="text-[2.4vh] text-amber-300">
              업데이트 {Math.round(staleMs / 60_000)}분 전
            </span>
          )}
          {fullscreen.supported && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation(); // 화면 탭(일시정지)으로 처리되지 않게
                void (fullscreen.active ? exitFullscreen() : enterFullscreen()).catch(() => {});
              }}
              className="rounded-md border border-white/20 px-[1vw] py-[0.3vh] text-[2.2vh] text-white/60 hover:text-white"
            >
              {fullscreen.active ? "전체화면 끄기" : "전체화면"}
            </button>
          )}
          <Link
            href="/cattle"
            onClick={(e) => {
              e.stopPropagation();
              void exitFullscreen().catch(() => {});
            }}
            className="rounded-md border border-white/20 px-[1vw] py-[0.3vh] text-[2.2vh] text-white/60 hover:text-white"
          >
            나가기
          </Link>
          {now && (
            <span>
              {String(now.getHours()).padStart(2, "0")}:{String(now.getMinutes()).padStart(2, "0")}
            </span>
          )}
        </div>
      </header>

      <main className="relative min-h-0 flex-1 px-[4vw] py-[3vh]">
        {slides.map((s, i) => (
          <section
            key={s.key}
            aria-hidden={i !== current}
            className={`absolute inset-x-[4vw] inset-y-[3vh] transition-opacity duration-700 ${
              i === current ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
          >
            {s.node}
          </section>
        ))}
      </main>

      <footer className="flex items-center gap-[1.2vw] px-[4vw] pb-[3vh]">
        {slides.map((s, i) => (
          <div key={s.key} className="h-[0.7vh] flex-1 overflow-hidden rounded-full bg-white/15">
            {i === current && (
              <div
                key={cycle}
                className="h-full rounded-full bg-white/70"
                style={{
                  animation: paused ? "none" : `tv-progress ${SLIDE_MS}ms linear forwards`,
                  width: paused ? "100%" : undefined,
                }}
              />
            )}
            {i < current && <div className="h-full w-full rounded-full bg-white/35" />}
          </div>
        ))}
      </footer>

      <style>{`@keyframes tv-progress { from { width: 0% } to { width: 100% } }`}</style>
    </div>
  );
}
