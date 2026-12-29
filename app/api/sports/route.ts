import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Hardcoded fallback channels in case the API key is not configured yet
const FALLBACK_CHANNELS = [
  {
    channel_id: "49",
    channel_name: "Sony Ten 3 HD",
    logo_url: "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?q=80&w=800",
  },
  {
    channel_id: "302",
    channel_name: "beIN SPORTS 1",
    logo_url: "https://images.unsplash.com/photo-1540747737956-37872404f80f?q=80&w=800",
  }
];

export async function GET() {
  const apiKey = process.env.DADDYLIVE_API_KEY;

  if (!apiKey) {
    return NextResponse.json({
      success: true,
      isFallback: true,
      channels: FALLBACK_CHANNELS,
      schedule: {},
      message: "Add DADDYLIVE_API_KEY to your env configuration to fetch real-time streams."
    });
  }

  const load = async (endpoint: string) => {
    const response = await fetch(
      `https://dlhd.st/daddyapi.php?key=${apiKey}&endpoint=${endpoint}`,
      { next: { revalidate: 60 }, signal: AbortSignal.timeout(8000) },
    );
    return response.ok ? response.json() : null;
  };
  const [channelsData, scheduleData] = await Promise.all([
    load("channels").catch(() => null),
    load("schedule").catch(() => null),
  ]);
  const hasChannels = Array.isArray(channelsData) && channelsData.length > 0;

  return NextResponse.json({
    success: true,
    isFallback: !hasChannels,
    channels: hasChannels ? channelsData : FALLBACK_CHANNELS,
    schedule: (scheduleData?.success && scheduleData.data) || {},
  });
}
