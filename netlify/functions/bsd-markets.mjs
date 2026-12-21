
const BASE = "https://sports.bzzoiro.com/api/v2/";

const MAX_PAGES = 40;
const PAGE_SIZE = 50;

async function bsdFetch(endpoint, token) {
  return fetch(BASE + endpoint, {
    headers: {
      Authorization: `Token ${token}`,
      Accept: "application/json"
    },
    signal: AbortSignal.timeout(8000)
  });
}

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

export default async (request) => {
  if (request.method !== "GET") {
    return json({ detail: "Method not allowed" }, 405);
  }

  const token = process.env.BSD_API_TOKEN;

  if (!token) {
    return json({
      detail: "BSD_API_TOKEN not configured"
    }, 500);
  }

  const params = new URL(request.url).searchParams;
  const mode = params.get("mode") || "live";
  const id = params.get("id");
  const validId = id && /^\d{1,12}$/.test(id);

  let endpoint;

  try {
    if (mode === "live") {
      endpoint = "events/live/";

    } else if (mode === "prediction" && validId) {
      endpoint = `events/${id}/prediction/`;

    } else if (mode === "odds" && validId) {
      endpoint = `events/${id}/odds/`;

    } else if (mode === "live_odds" && validId) {
      endpoint = `odds/?event_id=${id}&is_live=true`;

    } else if (mode === "all_live_odds" && validId) {

      const results = [];
      let count = null;
      let pages = 0;
      let complete = false;
      let warning = null;
      let offset = 0;

      const started = Date.now();

      while (pages < MAX_PAGES) {

        if (Date.now() - started > 18000) {
          warning = "Time limit reached";
          break;
        }

        const path =
          `odds/?event_id=${id}` +
          `&is_live=true` +
          `&limit=${PAGE_SIZE}` +
          `&offset=${offset}`;

        const response = await bsdFetch(path, token);

        if (!response.ok) {
          if (pages === 0) {
            return new Response(await response.text(), {
              status: response.status,
              headers: {
                "Content-Type": "application/json",
                "Cache-Control": "no-store"
              }
            });
          }

          warning = `BSD HTTP ${response.status}`;
          break;
        }

        const data = await response.json();

        if (!Array.isArray(data.results)) {
          warning = "Invalid BSD results";
          break;
        }

        if (count === null) {
          count = data.count ?? null;
        }

        results.push(...data.results);
        pages++;

        if (!data.next) {
          complete = true;
          break;
        }

        if (!data.results.length) {
          warning = "Empty page";
          break;
        }

        offset += data.results.length;
      }

      const unique = [
        ...new Map(
          results.map((item, i) => [
            item.id ?? `row-${i}`, item
          ])
        ).values()
      ];

      const markets = {};
      const bookmakers = new Set();

      for (const item of unique) {
        const market = item.market || "unknown";

        if (!markets[market]) {
          markets[market] = {
            count: 0,
            lines: new Set(),
            outcomes: new Set()
          };
        }

        markets[market].count++;

        if (item.line != null) {
          markets[market].lines.add(item.line);
        }

        if (item.outcome != null) {
          markets[market].outcomes.add(item.outcome);
        }

        if (item.bookmaker_name) {
          bookmakers.add(item.bookmaker_name);
        }
      }

      const marketSummary = Object.fromEntries(
        Object.entries(markets).map(([key, value]) => [
          key,
          {
            count: value.count,
            lines: [...value.lines],
            outcomes: [...value.outcomes]
          }
        ])
      );

      const summary = {
        event_id: Number(id),
        source: "BSD API",
        expected_count: count,
        received_count: unique.length,
        pages_loaded: pages,
        complete:
          complete &&
          (count === null || unique.length === count),
        warning,
        market_types: Object.keys(markets),
        markets: marketSummary,
        bookmakers: [...bookmakers],
        fetched_at: new Date().toISOString()
      };

      if (params.get("summary") === "true") {
        return json(summary);
      }

      return json({
        ...summary,
        results: unique
      });

    } else {
      return json({
        detail: "Invalid request"
      }, 400);
    }

    const response = await bsdFetch(endpoint, token);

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
