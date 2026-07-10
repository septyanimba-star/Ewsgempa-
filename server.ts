import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";

const PORT = 3000;

interface CacheEntry {
  data: any;
  timestamp: number;
}

const cache: Record<string, CacheEntry> = {};
const CACHE_DURATION_MS = 15 * 1000; // 15 seconds cache

async function fetchWithCache(url: string): Promise<any> {
  const now = Date.now();
  if (cache[url] && (now - cache[url].timestamp < CACHE_DURATION_MS)) {
    return cache[url].data;
  }

  // Set timeout for fetch
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Accept": "application/json"
      }
    });
    clearTimeout(id);

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    cache[url] = {
      data,
      timestamp: now
    };
    return data;
  } catch (error) {
    clearTimeout(id);
    console.error(`Error fetching BMKG from ${url}:`, error);
    // If we have cached data (even if expired), return it as fallback rather than throwing
    if (cache[url]) {
      console.log(`Returning expired cache for ${url} as fallback`);
      return cache[url].data;
    }
    throw error;
  }
}

async function startServer() {
  const app = express();

  app.use(express.json());

  // CORS headers just in case
  app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
    next();
  });

  // API Proxy Routes for BMKG TEWS (Tsunami & Earthquake Early Warning System)
  app.get("/api/bmkg/autogempa", async (req, res) => {
    try {
      const data = await fetchWithCache("https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json");
      res.json(data);
    } catch (error: any) {
      res.status(502).json({
        error: "Failed to fetch data from BMKG",
        details: error?.message || error
      });
    }
  });

  app.get("/api/bmkg/gempaterkini", async (req, res) => {
    try {
      const data = await fetchWithCache("https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json");
      res.json(data);
    } catch (error: any) {
      res.status(502).json({
        error: "Failed to fetch data from BMKG",
        details: error?.message || error
      });
    }
  });

  app.get("/api/bmkg/gempadirasakan", async (req, res) => {
    try {
      const data = await fetchWithCache("https://data.bmkg.go.id/DataMKG/TEWS/gempadirasakan.json");
      res.json(data);
    } catch (error: any) {
      res.status(502).json({
        error: "Failed to fetch data from BMKG",
        details: error?.message || error
      });
    }
  });

  // Simple status endpoint
  app.get("/api/health", (req, res) => {
    res.json({
      status: "healthy",
      timestamp: new Date().toISOString(),
      cacheKeys: Object.keys(cache)
    });
  });

  // Vite integration
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`EWS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});
