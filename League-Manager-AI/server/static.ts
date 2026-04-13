import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

function getDirname() {
  try {
    return __dirname;
  } catch {
    try {
      return path.dirname(fileURLToPath(import.meta.url));
    } catch {
      return process.cwd();
    }
  }
}

export function serveStatic(app: Express) {
  const dir = getDirname();
  const candidates = [
    path.resolve(dir, "public"),
    path.resolve(process.cwd(), "dist", "public"),
    path.resolve(process.cwd(), "League-Manager-AI", "dist", "public"),
  ];

  let distPath: string | undefined;
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      distPath = candidate;
      break;
    }
  }

  if (!distPath) {
    return;
  }

  const indexPath = path.resolve(distPath, "index.html");
  if (!fs.existsSync(indexPath)) {
    return;
  }

  console.log("Serving static files from:", distPath);

  app.use(express.static(distPath));

  app.get("/{*path}", (req: any, res: any, next: any) => {
    if (req.path.startsWith("/api") || req.path === "/healthz") {
      return next();
    }
    res.sendFile(indexPath);
  });
}
