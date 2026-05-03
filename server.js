const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { existsSync } = require("node:fs");
const crypto = require("node:crypto");

const rootDir = __dirname;
const dataDir = path.join(rootDir, "data");
const leadsFile = path.join(dataDir, "leads.json");
const adminsFile = path.join(dataDir, "admins.json");
const port = Number(process.env.PORT || 3000);
const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const sessionCookieName = "huytest_admin";
const sessionDurationMs = 8 * 60 * 60 * 1000;
const secureCookie = process.env.NODE_ENV === "production" ? "; Secure" : "";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

async function ensureDataFiles() {
  await fs.mkdir(dataDir, { recursive: true });
  if (!existsSync(leadsFile)) {
    await fs.writeFile(leadsFile, "[]\n", "utf8");
  }
  if (!existsSync(adminsFile)) {
    const defaultAdmin = createAdminRecord("admin", "admin123");
    await fs.writeFile(adminsFile, JSON.stringify([defaultAdmin], null, 2) + "\n", "utf8");
  } else {
    try {
      const admins = JSON.parse(await fs.readFile(adminsFile, "utf8"));
      if (!Array.isArray(admins) || admins.length === 0) {
        const defaultAdmin = createAdminRecord("admin", "admin123");
        await fs.writeFile(adminsFile, JSON.stringify([defaultAdmin], null, 2) + "\n", "utf8");
      }
    } catch (error) {
      const defaultAdmin = createAdminRecord("admin", "admin123");
      await fs.writeFile(adminsFile, JSON.stringify([defaultAdmin], null, 2) + "\n", "utf8");
    }
  }
}

async function readJsonFile(filePath, fallback) {
  await ensureDataFiles();
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch (error) {
    return fallback;
  }
}

async function writeJsonFile(filePath, value) {
  await ensureDataFiles();
  await fs.writeFile(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");
}

function readLeads() {
  return readJsonFile(leadsFile, []);
}

function writeLeads(leads) {
  return writeJsonFile(leadsFile, leads);
}

function readAdmins() {
  return readJsonFile(adminsFile, []);
}

function writeAdmins(admins) {
  return writeJsonFile(adminsFile, admins);
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(String(password), salt, 120000, 64, "sha512").toString("hex");
  return { salt, hash };
}

function createAdminRecord(username, password) {
  const passwordData = hashPassword(password);
  return {
    id: Date.now() + Math.floor(Math.random() * 1000),
    username: String(username).trim(),
    passwordHash: passwordData.hash,
    salt: passwordData.salt,
    createdAt: new Date().toISOString()
  };
}

function verifyPassword(password, admin) {
  const passwordData = hashPassword(password, admin.salt);
  const actual = Buffer.from(passwordData.hash, "hex");
  const expected = Buffer.from(admin.passwordHash, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function publicAdmin(admin) {
  return {
    id: admin.id,
    username: admin.username,
    createdAt: admin.createdAt
  };
}

function sendJson(response, statusCode, payload, headers = {}) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...headers
  });
  response.end(JSON.stringify(payload));
}

function parseCookies(request) {
  const cookieHeader = request.headers.cookie || "";
  return Object.fromEntries(cookieHeader.split(";").map((cookie) => {
    const [name, ...parts] = cookie.trim().split("=");
    return [name, decodeURIComponent(parts.join("=") || "")];
  }).filter(([name]) => name));
}

function signSession(payload) {
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", sessionSecret)
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

function getSessionPayload(request) {
  const cookies = parseCookies(request);
  const token = cookies[sessionCookieName];
  if (!token || !token.includes(".")) return null;

  const [encodedPayload, signature] = token.split(".");
  const expectedSignature = crypto
    .createHmac("sha256", sessionSecret)
    .update(encodedPayload)
    .digest("base64url");

  const signatureBuffer = Buffer.from(signature);
  const expectedSignatureBuffer = Buffer.from(expectedSignature);
  if (
    signatureBuffer.length !== expectedSignatureBuffer.length ||
    !crypto.timingSafeEqual(signatureBuffer, expectedSignatureBuffer)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    if (payload.role !== "admin" || payload.expiresAt <= Date.now()) return null;
    return payload;
  } catch (error) {
    return null;
  }
}

function setAdminCookie(response, username) {
  const token = signSession({
    role: "admin",
    username,
    expiresAt: Date.now() + sessionDurationMs
  });
  response.setHeader("Set-Cookie", [
    `${sessionCookieName}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${sessionDurationMs / 1000}${secureCookie}`
  ]);
}

function clearAdminCookie(response) {
  response.setHeader("Set-Cookie", [
    `${sessionCookieName}=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0${secureCookie}`
  ]);
}

function requireAdmin(request, response) {
  const session = getSessionPayload(request);
  if (!session) {
    sendJson(response, 401, { ok: false, message: "Bạn cần đăng nhập admin." });
    return null;
  }
  return session;
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let raw = "";
    request.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 100_000) {
        reject(new Error("Payload too large"));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(new Error("Invalid JSON"));
      }
    });
    request.on("error", reject);
  });
}

function sanitizeLead(input) {
  return {
    id: Date.now(),
    createdAt: new Date().toISOString(),
    source: String(input.source || "Website").slice(0, 80),
    name: String(input.name || "").trim().slice(0, 120),
    phone: String(input.phone || "").trim().slice(0, 40),
    email: String(input.email || "").trim().slice(0, 160),
    need: String(input.need || "").trim().slice(0, 160),
    message: String(input.message || "").trim().slice(0, 1200)
  };
}

async function handleApi(request, response, url) {
  if (url.pathname === "/api/health" && request.method === "GET") {
    sendJson(response, 200, { ok: true });
    return true;
  }

  if (url.pathname === "/api/admin/login" && request.method === "POST") {
    try {
      const body = await readJsonBody(request);
      const username = String(body.username || "admin").trim();
      const admins = await readAdmins();
      const admin = admins.find((item) => item.username === username);
      if (!admin || !verifyPassword(body.password || "", admin)) {
        clearAdminCookie(response);
        sendJson(response, 401, { ok: false, message: "Sai tài khoản hoặc mật khẩu admin." });
        return true;
      }
      setAdminCookie(response, admin.username);
      sendJson(response, 200, { ok: true, admin: publicAdmin(admin) });
    } catch (error) {
      sendJson(response, 400, { ok: false, message: error.message });
    }
    return true;
  }

  if (url.pathname === "/api/admin/me" && request.method === "GET") {
    const session = getSessionPayload(request);
    if (!session) {
      sendJson(response, 401, { ok: false });
      return true;
    }
    sendJson(response, 200, { ok: true, admin: { username: session.username } });
    return true;
  }

  if (url.pathname === "/api/admin/logout" && request.method === "POST") {
    clearAdminCookie(response);
    sendJson(response, 200, { ok: true });
    return true;
  }

  if (url.pathname === "/api/admin/users" && request.method === "GET") {
    if (!requireAdmin(request, response)) return true;
    const admins = await readAdmins();
    sendJson(response, 200, { ok: true, admins: admins.map(publicAdmin) });
    return true;
  }

  if (url.pathname === "/api/admin/users" && request.method === "POST") {
    if (!requireAdmin(request, response)) return true;
    const body = await readJsonBody(request);
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
      sendJson(response, 400, { ok: false, message: "Tên admin cần 3-32 ký tự, chỉ gồm chữ, số, ., _ hoặc -." });
      return true;
    }
    if (password.length < 6) {
      sendJson(response, 400, { ok: false, message: "Mật khẩu cần ít nhất 6 ký tự." });
      return true;
    }
    const admins = await readAdmins();
    if (admins.some((admin) => admin.username === username)) {
      sendJson(response, 409, { ok: false, message: "Tài khoản admin đã tồn tại." });
      return true;
    }
    const admin = createAdminRecord(username, password);
    admins.push(admin);
    await writeAdmins(admins);
    sendJson(response, 201, { ok: true, admin: publicAdmin(admin) });
    return true;
  }

  const adminDeleteMatch = url.pathname.match(/^\/api\/admin\/users\/(\d+)$/);
  if (adminDeleteMatch && request.method === "DELETE") {
    const session = requireAdmin(request, response);
    if (!session) return true;
    const id = Number(adminDeleteMatch[1]);
    const admins = await readAdmins();
    const target = admins.find((admin) => admin.id === id);
    if (!target) {
      sendJson(response, 404, { ok: false, message: "Không tìm thấy tài khoản admin." });
      return true;
    }
    if (target.username === session.username) {
      sendJson(response, 400, { ok: false, message: "Không thể xóa tài khoản đang đăng nhập." });
      return true;
    }
    if (admins.length <= 1) {
      sendJson(response, 400, { ok: false, message: "Cần giữ lại ít nhất một tài khoản admin." });
      return true;
    }
    await writeAdmins(admins.filter((admin) => admin.id !== id));
    sendJson(response, 200, { ok: true });
    return true;
  }

  if (url.pathname === "/api/leads" && request.method === "POST") {
    try {
      const body = await readJsonBody(request);
      const lead = sanitizeLead(body);
      if (!lead.name || !lead.phone) {
        sendJson(response, 400, { ok: false, message: "Vui lòng nhập họ tên và số điện thoại." });
        return true;
      }
      const leads = await readLeads();
      leads.unshift(lead);
      await writeLeads(leads);
      sendJson(response, 201, { ok: true, lead });
    } catch (error) {
      sendJson(response, 400, { ok: false, message: error.message });
    }
    return true;
  }

  if (url.pathname === "/api/leads" && request.method === "GET") {
    if (!requireAdmin(request, response)) return true;
    sendJson(response, 200, { ok: true, leads: await readLeads() });
    return true;
  }

  if (url.pathname === "/api/leads" && request.method === "DELETE") {
    if (!requireAdmin(request, response)) return true;
    await writeLeads([]);
    sendJson(response, 200, { ok: true });
    return true;
  }

  const deleteMatch = url.pathname.match(/^\/api\/leads\/(\d+)$/);
  if (deleteMatch && request.method === "DELETE") {
    if (!requireAdmin(request, response)) return true;
    const id = Number(deleteMatch[1]);
    const leads = (await readLeads()).filter((lead) => lead.id !== id);
    await writeLeads(leads);
    sendJson(response, 200, { ok: true });
    return true;
  }

  return false;
}

async function serveStatic(request, response, url) {
  const requestedPath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const safePath = path.normalize(requestedPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(rootDir, safePath);

  if (!filePath.startsWith(rootDir)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  try {
    const stats = await fs.stat(filePath);
    const finalPath = stats.isDirectory() ? path.join(filePath, "index.html") : filePath;
    const ext = path.extname(finalPath).toLowerCase();
    const body = await fs.readFile(finalPath);
    response.writeHead(200, {
      "Content-Type": mimeTypes[ext] || "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-store" : "public, max-age=3600"
    });
    response.end(body);
  } catch (error) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Không tìm thấy trang.");
  }
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);
  try {
    if (await handleApi(request, response, url)) return;
    await serveStatic(request, response, url);
  } catch (error) {
    sendJson(response, 500, { ok: false, message: "Lỗi server." });
  }
});

ensureDataFiles().then(() => {
  server.listen(port, () => {
    console.log(`Huy Test Home server: http://localhost:${port}`);
    console.log("Default admin: admin / admin123");
  });
});
