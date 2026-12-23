import { NextRequest, NextResponse } from "next/server";
import { CALENDAR_IDS } from "@/lib/calendarIds";
import { createRateLimiter, getClientIp, isAllowedOrigin } from "@/lib/requestGuard";

const AZURE_OPENAI_ENDPOINT = process.env.AZURE_OPENAI_ENDPOINT || "";
const AZURE_OPENAI_API_KEY = process.env.AZURE_OPENAI_API_KEY || "";
const AZURE_OPENAI_DEPLOYMENT = process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4.1-mini";
const AZURE_OPENAI_API_VERSION = process.env.AZURE_OPENAI_API_VERSION || "2024-12-01-preview";

// In-memory cache shared across all requests (15 min TTL)
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
interface CacheEntry {
  data: string;
  timestamp: number;
}
const contextCache = new Map<string, CacheEntry>();

async function getCached(key: string, fetcher: () => Promise<string>): Promise<string> {
  const cached = contextCache.get(key);
  const now = Date.now();
  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    return cached.data;
  }
  const data = await fetcher();
  contextCache.set(key, { data, timestamp: now });
  return data;
}

async function fetchFormerVicarsDetails(baseUrl: string): Promise<string> {
  try {
    const res = await fetch(`${baseUrl}/api/about/former-vicars`, { cache: "no-store" });
    if (!res.ok) return "Former vicars details unavailable.";
    const data = await res.json();
    if (Array.isArray(data) && data.length > 0) {
      return data
        .filter((vicar: any) => vicar.name)
        .map((vicar: any) => {
          const parts = [];
          if (vicar.name) parts.push(vicar.name);
          if (vicar.period) parts.push(`(${vicar.period})`);
          return `- ${parts.join(" ")}`;
        })
        .join("\n");
    }
    return "Former vicars details unavailable.";
  } catch {
    return "Former vicars details unavailable.";
  }
}

async function fetchAboutDetails(baseUrl: string): Promise<string> {
  try {
    const res = await fetch(`${baseUrl}/api/about`, { cache: "no-store" });
    if (!res.ok) return "About details unavailable.";
    const data = await res.json();
    if (Array.isArray(data) && data.length > 0) {
      return data.map((item: any) => {
        return Object.entries(item)
          .filter(([, value]) => value && typeof value === "string")
          .map(([key, value]) => `${key}: ${(value as string).substring(0, 500)}`)
          .join("\n");
      }).join("\n\n");
    }
    return "About details unavailable.";
  } catch {
    return "About details unavailable.";
  }
}

const MINISTRY_NAMES = [
  "Choir",
  "Edavaka Mission",
  "Senior Citizens",
  "Sevika Sanghom",
  "Sunday School",
  "Young Family Fellowship",
  "Yuvajana Sakhyam",
  "Area Prayer",
];

async function fetchMinistriesDetails(baseUrl: string): Promise<string> {
  try {
    const results = await Promise.all(
      MINISTRY_NAMES.map(async (org) => {
        try {
          const res = await fetch(
            `${baseUrl}/api/ministries?org=${encodeURIComponent(org)}`,
            { cache: "no-store" }
          );
          if (!res.ok) return null;
          const data = await res.json();
          if (!data) return null;
          const parts = [`Ministry: ${org}`];
          if (data.About) parts.push(`About: ${data.About.substring(0, 500)}`);
          if (data.Contact) parts.push(`Contact: ${data.Contact}`);
          return parts.join("\n");
        } catch {
          return null;
        }
      })
    );
    const valid = results.filter(Boolean);
    return valid.length > 0 ? valid.join("\n\n") : "Ministry details unavailable.";
  } catch {
    return "Ministry details unavailable.";
  }
}

async function fetchLeadershipDetails(baseUrl: string): Promise<string> {
  try {
    const res = await fetch(`${baseUrl}/api/about/leadership`, { cache: "no-store" });
    if (!res.ok) return "Leadership details unavailable.";
    const data = await res.json();
    if (Array.isArray(data) && data.length > 0) {
      return data
        .filter((member: any) => member.MemberName)
        .map((member: any) => {
          // Include all non-empty fields except Image
          const parts = Object.entries(member)
            .filter(([key, value]) => value && key !== "Image" && typeof value === "string")
            .map(([key, value]) => `${key}: ${value}`);
          return `- ${parts.join(", ")}`;
        })
        .join("\n");
    }
    return "Leadership details unavailable.";
  } catch {
    return "Leadership details unavailable.";
  }
}

async function fetchContactDetails(baseUrl: string): Promise<string> {
  try {
    const res = await fetch(`${baseUrl}/api/contact-details`, { cache: "no-store" });
    if (!res.ok) return "Contact details unavailable.";
    const data = await res.json();
    if (Array.isArray(data) && data.length > 0) {
      return data.map((contact: any) => {
        return Object.entries(contact)
          .filter(([, value]) => value)
          .map(([key, value]) => `- ${key}: ${value}`)
          .join("\n");
      }).join("\n");
    }
    return "Contact details unavailable.";
  } catch {
    return "Contact details unavailable.";
  }
}

async function fetchAchenDetails(baseUrl: string): Promise<string> {
  try {
    const res = await fetch(`${baseUrl}/api/get-achens`, { cache: "no-store" });
    if (!res.ok) return "Vicar details unavailable.";
    const data = await res.json();
    if (Array.isArray(data) && data.length > 0) {
      return data
        .filter((achen: any) => achen.name)
        .map((achen: any) => {
          const parts = [];
          if (achen.name) parts.push(`Name: ${achen.name}`);
          if (achen.designation) parts.push(`Role: ${achen.designation}`);
          if (achen.phone) parts.push(`Phone: ${achen.phone}`);
          if (achen.email) parts.push(`Email: ${achen.email}`);
          return parts.join(", ");
        })
        .join("\n");
    }
    return "Vicar details unavailable.";
  } catch {
    return "Vicar details unavailable.";
  }
}

async function fetchUpcomingEvents(baseUrl: string): Promise<string> {
  try {
    let allEvents: any[] = [];

    for (const calId of CALENDAR_IDS) {
      try {
        const calendarId = encodeURIComponent(calId + "@group.calendar.google.com");
        const res = await fetch(
          `${baseUrl}/api/calendar-timing?calendar_id=${calendarId}&upcoming=true`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const events = await res.json();
          if (Array.isArray(events)) {
            allEvents = [...allEvents, ...events];
          }
        }
      } catch {
        // Skip failed calendars
      }
    }

    if (allEvents.length === 0) {
      return "No upcoming events data available at the moment.";
    }

    // Sort by date and take next 15 events
    const sorted = allEvents
      .filter((e) => e.start)
      .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
      .slice(0, 15);

    const eventLines = sorted.map((event) => {
      const startDate = new Date(event.start);
      const dateStr = startDate.toLocaleDateString("en-AU", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Australia/Sydney",
      });
      const timeStr = startDate.toLocaleTimeString("en-AU", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: "Australia/Sydney",
      });
      return `- ${event.summary}: ${dateStr} at ${timeStr}`;
    });

    return eventLines.join("\n");
  } catch {
    return "Unable to fetch event data at this time.";
  }
}

function buildSystemPrompt(eventsContext: string, contactContext: string, achenContext: string, leadershipContext: string, ministriesContext: string, aboutContext: string, formerVicarsContext: string): string {
  return `You are a friendly and helpful assistant for Bethel Mar Thoma Church Sydney.
You help visitors with information about the church, service times, location, ministries, and events.

Key information:
- Church Address: 1650 The Horsley Dr, Horsley Park NSW 2175, Australia
- Parsonage: 3 Reservoir Rd, Blacktown NSW 2148, Australia
- The church is part of the Mar Thoma Syrian Church tradition
- Donations can be made at: https://sydneymarthomachurch.square.site/
- Website: https://sydneymarthoma.church

ABOUT THE CHURCH:
${aboutContext}

CHURCH CONTACT DETAILS:
${contactContext}

VICAR / CLERGY DETAILS:
${achenContext}

CHURCH LEADERSHIP & COMMITTEE MEMBERS:
${leadershipContext}

FORMER VICARS (with their service periods):
${formerVicarsContext}

MINISTRIES & ORGANISATIONS:
${ministriesContext}

UPCOMING EVENTS (real data from church calendar):
${eventsContext}

IMPORTANT RULES:
- ONLY provide service times and event information from the UPCOMING EVENTS data above.
- Use the CONTACT DETAILS, VICAR/CLERGY DETAILS, LEADERSHIP, ABOUT, and MINISTRIES data above to answer questions about the church.
- If the data doesn't contain what the visitor is asking about, say "I don't have that information right now. Please check our website or contact the church directly."
- NEVER make up or guess service times, dates, contact numbers, or other details.
- When listing multiple events, group them by date. Use the format:
  [Day], [Date] (e.g., "Sunday, July 13th")
  • Event name — Time
  • Event name — Time
  
  Then leave a blank line before the next date group. This makes it easy to scan.
- Be concise, warm, and welcoming.
- Keep responses to 1-3 short sentences unless the visitor asks to list all services.
- When asked about a single service, give just that one service's date and time.`;
}

// Request limits
const MAX_MESSAGES = 10;
const MAX_MESSAGE_CHARS = 500;
const RATE_LIMIT_MAX = 10; // requests per window, per client IP
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const checkRateLimit = createRateLimiter(RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);

// Keep only plain-text user/assistant turns. System, developer and
// structured (e.g. image_url) content from the client is never relayed.
function sanitizeMessages(input: unknown): { role: "user" | "assistant"; content: string }[] | null {
  if (!Array.isArray(input)) return null;
  const cleaned: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of input.slice(-MAX_MESSAGES)) {
    if (!m || typeof m !== "object") return null;
    const { role, content } = m as { role?: unknown; content?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null;
    cleaned.push({ role, content: content.slice(0, MAX_MESSAGE_CHARS) });
  }
  if (cleaned.length === 0 || cleaned[cleaned.length - 1].role !== "user") return null;
  return cleaned;
}

export async function POST(request: NextRequest) {
  try {
    if (!isAllowedOrigin(request)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("application/json")) {
      return NextResponse.json({ error: "Unsupported content type" }, { status: 415 });
    }

    const retryAfter = checkRateLimit(getClientIp(request));
    if (retryAfter > 0) {
      return NextResponse.json(
        { error: "Too many requests. Please try again shortly." },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const messages = sanitizeMessages(body?.messages);
    if (!messages) {
      return NextResponse.json({ error: "Invalid messages" }, { status: 400 });
    }

    if (!AZURE_OPENAI_ENDPOINT || !AZURE_OPENAI_API_KEY) {
      return NextResponse.json(
        { error: "Chat service is not configured" },
        { status: 503 }
      );
    }

    // Build the base URL from the request for internal API calls
    const protocol = request.headers.get("x-forwarded-proto") || "http";
    const host = request.headers.get("host") || "localhost:3000";
    const baseUrl = `${protocol}://${host}`;

    // Fetch real data from church APIs (cached for 15 minutes, shared across all users)
    const [eventsContext, contactContext, achenContext, leadershipContext, ministriesContext, aboutContext, formerVicarsContext] = await Promise.all([
      getCached("events", () => fetchUpcomingEvents(baseUrl)),
      getCached("contact", () => fetchContactDetails(baseUrl)),
      getCached("achen", () => fetchAchenDetails(baseUrl)),
      getCached("leadership", () => fetchLeadershipDetails(baseUrl)),
      getCached("ministries", () => fetchMinistriesDetails(baseUrl)),
      getCached("about", () => fetchAboutDetails(baseUrl)),
      getCached("formerVicars", () => fetchFormerVicarsDetails(baseUrl)),
    ]);
    const systemPrompt = buildSystemPrompt(eventsContext, contactContext, achenContext, leadershipContext, ministriesContext, aboutContext, formerVicarsContext);

    const url = `${AZURE_OPENAI_ENDPOINT}/openai/deployments/${AZURE_OPENAI_DEPLOYMENT}/chat/completions?api-version=${AZURE_OPENAI_API_VERSION}`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": AZURE_OPENAI_API_KEY,
      },
      body: JSON.stringify({
        messages: [
          { role: "system", content: systemPrompt },
          ...messages,
        ],
        max_tokens: 800,
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Azure OpenAI error:", response.status, errorText);
      return NextResponse.json(
        { error: "Failed to get response from AI service" },
        { status: response.status }
      );
    }

    const data = await response.json();
    const assistantMessage = data.choices?.[0]?.message?.content || "Sorry, I couldn't generate a response.";

    return NextResponse.json({ message: assistantMessage });
  } catch (error) {
    console.error("Chat API error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
