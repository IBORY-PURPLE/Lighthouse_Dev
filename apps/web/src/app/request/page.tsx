import type { Metadata } from "next";
import { isLiveEnabled, liveAdvanceMode } from "@/lib/liveConfig";
import { RequestGuide } from "./RequestGuide";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "상품 요청 · LightHouse" };

export default function RequestPage() {
  const manual = liveAdvanceMode() === "manual";
  return <RequestGuide manual={manual} live={isLiveEnabled()} />;
}
