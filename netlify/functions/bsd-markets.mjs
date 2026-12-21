
const BASE = "https://sports.bzzoiro.com/api/v2/";

export default async (request) => {
  if (request.method !== "GET") {
    return Response.json(
      { detail: "Method not allowed" },
      { status: 405 }
    );
  }

  const token = process.env.BSD_API_TOKEN;

  if (!token) {
    return Response.json(
      { detail: "BSD_API_TOKEN not configured" },
      { status: 500 }
    );
  }

  const params = new URL(request.url).searchParams;
  const mode = params.get("mode") || "live";
  const id = params.get("id");

  let endpoint;
  const validId = id && /^\d{1,12}$/.test(id);

  if (mode === "live") {
    endpoint = "events/live/";

  } else if (mode === "prediction" && validId) {
    endpoint = `events/${id}/prediction/`;

  } else if (mode === "odds" && validId) {
    endpoint = `events/${id}/odds/`;

  } else if (mode === "live_odds" && validId) {
    endpoint = `odds/?event_id=${id}&is_live=true`;

  } else {
    return Response.json(
      { detail: "Invalid request" },
      { status: 400 }
    );
  }

  try {
    const response = await fetch(BASE + endpoint, {
      headers: {
        Authorization: `Token ${token}`,
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(15000)
    });

    return new Response(await response.text(), {
      status: response.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      }
    });

  } catch {
    return Response.json(
      { detail: "BSD API request failed" },
      { status: 502 }
    );
  }
};
