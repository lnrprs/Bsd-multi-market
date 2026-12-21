
const BASE = "https://sports.bzzoiro.com/api/v2/";

export default async (request) => {
  const token = process.env.BSD_API_TOKEN;

  const json = (data, status = 200) =>
    Response.json(data, {
      status,
      headers: { "Cache-Control": "no-store" }
    });

  if (request.method !== "GET") {
    return json({ detail: "Method not allowed" }, 405);
  }

  if (!token) {
    return json({ detail: "BSD_API_TOKEN missing" }, 500);
  }

  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") || "live";
  const id = url.searchParams.get("id");
  const validId = /^\d{1,12}$/.test(id || "");

  const signal = AbortSignal.timeout(20000);

  async function getBSD(endpoint) {
    return fetch(BASE + endpoint, {
      headers: {
        Authorization: `Token ${token}`,
        Accept: "application/json"
      },
      signal
    });
  }

  try {
    let endpoint;

    if (mode === "live") {
      endpoint = "events/live/";
    } else if (mode === "prediction" && validId) {
      endpoint = `events/${id}/prediction/`;
    } else if (mode === "odds" && validId) {
      endpoint = `events/${id}/odds/`;
    } else if (mode === "live_odds" && validId) {
      endpoint = `odds/?event_id=${id}&is_live=true`;
    } else if (mode === "stats" && validId) {
      endpoint = `events/${id}/stats/`;
    } else if (mode === "incidents" && validId) {
      endpoint = `events/${id}/incidents/`;
    } else if (mode === "all_live_odds" && validId) {
      const results = [];
      const visited = new Set();

      let next =
        `odds/?event_id=${id}&is_live=true&limit=100`;

      let pages = 0;
      let total = null;
      let error = null;

      while (next && pages < 40) {
        if (visited.has(next)) {
          error = "Repeated pagination URL";
          break;
        }

        visited.add(next);

        try {
          const response = await getBSD(next);

          if (!response.ok) {
            error = `BSD HTTP ${response.status}`;
            break;
          }

          const data = await response.json();

          if (!Array.isArray(data.results)) {
            error = "Invalid BSD odds response";
            break;
          }

          total = data.count ?? total;
          results.push(...data.results);
          pages++;

          if (data.next) {
            const nextUrl = new URL(data.next, BASE);
            const baseUrl = new URL(BASE);

            if (
              nextUrl.origin !== baseUrl.origin ||
              nextUrl.pathname !== "/api/v2/odds/" ||
              nextUrl.searchParams.get("event_id") !== id ||
              nextUrl.searchParams.get("is_live") !== "true"
            ) {
              error = "Invalid pagination URL";
              break;
            }

            next = nextUrl.pathname.replace(
              "/api/v2/", ""
            ) + nextUrl.search;
          } else {
            next = null;
          }
        } catch {
          error = "BSD pagination interrupted";
          break;
        }
      }

      const markets = {};

      for (const item of results) {
        const key = item.market || "unknown";
        markets[key] = (markets[key] || 0) + 1;
      }

      const complete =
        !next &&
        !error &&
        (total === null || results.length === total);

      const summary =
        url.searchParams.get("summary") === "true";

      return json({
        event_id: Number(id),
        source: "BSD",
        is_live: true,
        count: total,
        received: results.length,
        pages,
        complete,
        error,
        markets,
        ...(summary ? {} : { results })
      }, pages === 0 ? 502 : 200);
    } else {
      return json({
        detail: "Invalid request",
        supported_modes: [
          "live",
          "prediction",
          "odds",
          "live_odds",
          "all_live_odds",
          "stats",
          "incidents"
        ]
      }, 400);
    }

    const response = await getBSD(endpoint);

    return new Response(await response.text(), {
      status: response.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      }
    });

  } catch {
    return json({
      detail: "BSD API request failed"
    }, 502);
  }
};
