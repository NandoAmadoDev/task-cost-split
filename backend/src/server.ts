import "dotenv/config";
import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import { Pool } from "pg";
import bcrypt from "bcryptjs";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { z } from "zod";

const port = Number(process.env.PORT || 3000);
const databaseUrl = process.env.DATABASE_URL;
const jwtSecret = process.env.JWT_SECRET;
if (!databaseUrl || !jwtSecret || jwtSecret.length < 32) {
  throw new Error("Configure DATABASE_URL e JWT_SECRET (mínimo de 32 caracteres) no .env");
}
const secret: string = jwtSecret;
const pool = new Pool({ connectionString: databaseUrl });
const app = express();
app.disable("x-powered-by");
app.use(helmet());
const allowedOrigins = (process.env.CORS_ORIGINS || "http://localhost:8081")
  .split(",").map((s) => s.trim()).filter(Boolean);
app.use(cors({ origin(origin, cb) {
  if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
  cb(new Error("Origem CORS não permitida"));
}}));
app.use(express.json({ limit: "32kb" }));

const emailSchema = z.string().email().max(254).transform((s) => s.trim().toLowerCase());
const signUpSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: emailSchema,
  password: z.string().min(8).max(128),
});
const signInSchema = z.object({ email: emailSchema, password: z.string().min(1) });

type PublicUser = { id: string; name: string; email: string };
function respondAuth(res: Response, user: PublicUser, status = 200) {
  const token = jwt.sign({ sub: user.id }, secret, { expiresIn: "12h" });
  return res.status(status).json({ ...user, token });
}

app.get("/api/v1/health", async (_req, res, next) => {
  try { await pool.query("SELECT 1"); res.json({ status: "ok" }); }
  catch (error) { next(error); }
});

app.post("/api/v1/users/sign-up", async (req, res, next) => {
  try {
    const parsed = signUpSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Dados inválidos: nome, e-mail e senha (mínimo 8 caracteres)." });
    const { name, email, password } = parsed.data;
    const passwordHash = await bcrypt.hash(password, 12);
    const user: PublicUser = { id: randomUUID(), name, email };
    await pool.query(
      "INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4)",
      [user.id, name, email, passwordHash]
    );
    return respondAuth(res, user, 201);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505")
      return res.status(409).json({ message: "Este e-mail já está cadastrado." });
    next(error);
  }
});

app.post("/api/v1/users/sign-in", async (req, res, next) => {
  try {
    const parsed = signInSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "E-mail ou senha inválidos." });
    const { rows } = await pool.query<PublicUser & { password_hash: string }>(
      "SELECT id, name, email, password_hash FROM users WHERE LOWER(email) = $1 LIMIT 1",
      [parsed.data.email]
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(parsed.data.password, user.password_hash)))
      return res.status(401).json({ message: "E-mail ou senha inválidos." });
    return respondAuth(res, { id: user.id, name: user.name, email: user.email });
  } catch (error) { next(error); }
});

app.get("/api/v1/users/me", async (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const token = /^Bearer (.+)$/i.exec(header)?.[1];
    if (!token) return res.status(401).json({ message: "Token ausente." });
    let payload: string | JwtPayload;
    try { payload = jwt.verify(token, secret); }
    catch { return res.status(401).json({ message: "Token inválido ou expirado." }); }
    if (typeof payload === "string" || typeof payload.sub !== "string")
      return res.status(401).json({ message: "Token inválido." });
    const { rows } = await pool.query<PublicUser>(
      "SELECT id, name, email FROM users WHERE id = $1 LIMIT 1", [payload.sub]
    );
    if (!rows[0]) return res.status(401).json({ message: "Usuário não encontrado." });
    return res.json(rows[0]);
  } catch (error) { next(error); }
});

app.use((_req, res) => res.status(404).json({ message: "Rota não encontrada." }));
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err.message);
  res.status(500).json({ message: "Erro interno do servidor." });
});
app.listen(port, "0.0.0.0", () => console.log(`API disponível na porta ${port}`));
