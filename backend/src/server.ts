import { calculateSplit } from "./utils/split-calculator";
import "dotenv/config";

import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";

import cors from "cors";
import helmet from "helmet";
import { Pool, type PoolClient } from "pg";
import bcrypt from "bcryptjs";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { z } from "zod";

// ========================================
// CONFIGURAÇÕES
// ========================================

const port = Number(process.env.PORT || 3000);
const databaseUrl = process.env.DATABASE_URL;
const jwtSecret = process.env.JWT_SECRET;

if (!databaseUrl || !jwtSecret || jwtSecret.length < 32) {
  throw new Error(
    "Configure DATABASE_URL e JWT_SECRET (mínimo de 32 caracteres) no .env"
  );
}

const secret: string = jwtSecret;
const pool = new Pool({ connectionString: databaseUrl });

const app = express();

app.disable("x-powered-by");
app.use(helmet());

const allowedOrigins = (
  process.env.CORS_ORIGINS || "http://localhost:8081"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, cb) {
      if (!origin || allowedOrigins.includes(origin)) {
        return cb(null, true);
      }

      cb(new Error("Origem CORS não permitida"));
    },
  })
);

app.use(express.json({ limit: "32kb" }));

// ========================================
// VALIDAÇÕES DE USUÁRIO
// ========================================

const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((s) => s.toLowerCase());

const signUpSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: emailSchema,
  password: z.string().min(8).max(128),
});

const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

type PublicUser = {
  id: string;
  name: string;
  email: string;
};

// ========================================
// VALIDAÇÕES DE ATIVIDADE
// ========================================

const dateSchema = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);

  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    year >= 1 &&
    year <= 9999 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}, "Data inválida. Utilize YYYY-MM-DD.");

const activityFields = z.object({
  title: z.string().trim().min(2).max(150),

  description: z.string().trim().nullable().optional(),

  start_date: dateSchema.nullable().optional(),

  end_date: dateSchema.nullable().optional(),

  status: z
    .enum(["active", "completed", "cancelled"])
    .optional(),
});

const createActivitySchema = activityFields;

const updateActivitySchema = activityFields.partial().refine(
  (data) => Object.keys(data).length > 0,
  "Informe pelo menos um campo para atualização."
);

const uuidSchema = z.string().uuid();

type Activity = {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
  status: "active" | "completed" | "cancelled";
  created_at: Date;
  updated_at: Date;
};

const activityColumns = `
  id,
  user_id,
  title,
  description,
  TO_CHAR(start_date, 'YYYY-MM-DD') AS start_date,
  TO_CHAR(end_date, 'YYYY-MM-DD') AS end_date,
  status,
  created_at,
  updated_at
`;

// ========================================
// VALIDAÇÕES DE PARTICIPANTES
// ========================================

// Um participante pertence a uma atividade, não a uma conta.
// O acesso é permitido apenas ao dono da atividade.
const participantEmailSchema = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === ""
      ? null
      : value,
  emailSchema.nullable().optional()
);

// Campos PIX opcionais. String vazia é interpretada como NULL,
// permitindo que o participante remova seus dados PIX na edição.
const optionalPixText = (maxLength: number) =>
  z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? null : value,
    z.string().trim().min(1).max(maxLength).nullable().optional()
  );

const pixKeyTypeSchema = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? null : value,
  z.enum(["cpf", "cnpj", "email", "phone", "random"]).nullable().optional()
);

const participantFields = z.object({
  name: z.string().trim().min(2).max(150),
  email: participantEmailSchema,
  pix_key_type: pixKeyTypeSchema,
  pix_key: optionalPixText(255),
  pix_holder_name: optionalPixText(150),
  pix_city: optionalPixText(100),
});

const createParticipantSchema = participantFields;
const updateParticipantSchema = participantFields.partial().refine(
  (data) => Object.keys(data).length > 0,
  "Informe pelo menos um campo para atualização."
);

type Participant = {
  id: string;
  activity_id: string;
  name: string;
  email: string | null;
  pix_key_type: "cpf" | "cnpj" | "email" | "phone" | "random" | null;
  pix_key: string | null;
  pix_holder_name: string | null;
  pix_city: string | null;
  created_at: Date;
  updated_at: Date;
};

const participantColumns = `
  p.id, p.activity_id, p.name, p.email,
  p.pix_key_type, p.pix_key, p.pix_holder_name, p.pix_city,
  p.created_at, p.updated_at
`;

// Validação de consistência dos dados PIX após mesclar uma edição parcial.
// Campos de titular/cidade são opcionais no cadastro, mas obrigatórios
// para gerar um QR Code na etapa seguinte.
function validPixData(data: {
  pix_key_type?: Participant["pix_key_type"];
  pix_key?: string | null;
}): boolean {
  const type = data.pix_key_type;
  const key = data.pix_key;
  if (!type && !key) return true;
  if (!type || !key) return false;

  switch (type) {
    case "cpf": return /^\d{11}$/.test(key);
    case "cnpj": return /^\d{14}$/.test(key);
    case "email": return emailSchema.safeParse(key).success;
    case "phone": return /^\+55\d{10,11}$/.test(key);
    case "random": return uuidSchema.safeParse(key).success;
    default: return false;
  }
}


// Verifica a titularidade e evita mostrar dados de outros usuários.
async function userOwnsActivity(activityId: string, userId: string) {
  const result = await pool.query(
    `SELECT 1 FROM activities WHERE id = $1 AND user_id = $2`,
    [activityId, userId]
  );
  return result.rowCount !== 0;
}

// Retorna true apenas para violação da restrição UNIQUE.
function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  );
}

// ========================================
// VALIDAÇÕES DE DESPESAS
// ========================================

// Valores monetários: positivos, no máximo 2 casas decimais,
// compatíveis com NUMERIC(12, 2) no PostgreSQL.
const expenseAmountSchema = z.number().finite().positive().refine(
  (value) => value <= 9999999999.99 && Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
  "Informe um valor positivo com até duas casas decimais."
);

// null restaura a divisão entre todos; campo omitido preserva o modo atual.
const participantIdsSchema = z.array(uuidSchema).min(1).max(100).refine(
  (ids) => new Set(ids).size === ids.length,
  "Não informe participantes duplicados."
).nullable().optional();

const expenseFields = z.object({
  participant_ids: participantIdsSchema,
  paid_by_participant_id: uuidSchema,
  description: z.string().trim().min(2).max(150),
  amount: expenseAmountSchema,
  category: z.string().trim().min(1).max(40),
  expense_date: dateSchema,
});

// Campos opcionais na criação respeitam os padrões do banco.
const createExpenseSchema = expenseFields.extend({
  category: expenseFields.shape.category.optional(),
  expense_date: expenseFields.shape.expense_date.optional(),
});

const updateExpenseSchema = expenseFields.partial().refine(
  (data) => Object.keys(data).length > 0,
  "Informe pelo menos um campo para atualização."
);

type Expense = {
  id: string;
  activity_id: string;
  paid_by_participant_id: string;
  description: string;
  // pg retorna NUMERIC como string para preservar precisão.
  amount: string;
  category: string;
  expense_date: string;
  created_at: Date;
  updated_at: Date;
  participant_ids: string[] | null;
};

const expenseColumns = `
  e.id,
  e.activity_id,
  e.paid_by_participant_id,
  e.description,
  e.amount,
  e.category,
  TO_CHAR(e.expense_date, 'YYYY-MM-DD') AS expense_date,
  e.created_at,
  e.updated_at,
  (
    SELECT ARRAY_AGG(ep.participant_id ORDER BY ep.participant_id)
    FROM expense_participants ep
    WHERE ep.expense_id = e.id
  ) AS participant_ids
`;

// Garante que os IDs selecionados pertencem à atividade.
// A consulta acontece na mesma transação da gravação.
async function validateExpenseParticipants(
  client: PoolClient,
  activityId: string,
  participantIds: string[]
): Promise<boolean> {
  const result = await client.query<{ id: string }>(
    `SELECT id FROM activity_participants
     WHERE activity_id = $1 AND id = ANY($2::uuid[])`,
    [activityId, participantIds]
  );
  return result.rows.length === participantIds.length;
}

async function replaceExpenseParticipants(
  client: PoolClient,
  expenseId: string,
  participantIds: string[] | null
): Promise<void> {
  await client.query(
    `DELETE FROM expense_participants WHERE expense_id = $1`,
    [expenseId]
  );

  if (participantIds?.length) {
    await client.query(
      `INSERT INTO expense_participants (expense_id, participant_id)
       SELECT $1::uuid, selected.participant_id
       FROM UNNEST($2::uuid[]) AS selected(participant_id)`,
      [expenseId, participantIds]
    );
  }
}

// ========================================
// AUTENTICAÇÃO JWT
// ========================================

function respondAuth(
  res: Response,
  user: PublicUser,
  status = 200
) {
  const token = jwt.sign(
    { sub: user.id },
    secret,
    { expiresIn: "12h" }
  );

  return res.status(status).json({
    ...user,
    token,
  });
}

// Middleware para proteger as rotas
function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const header = req.headers.authorization || "";
  const token = /^Bearer (.+)$/i.exec(header)?.[1];

  if (!token) {
    res.status(401).json({
      message: "Token de autenticação ausente.",
    });
    return;
  }

  try {
    const payload: string | JwtPayload = jwt.verify(
      token,
      secret
    );

    if (
      typeof payload === "string" ||
      typeof payload.sub !== "string" ||
      !uuidSchema.safeParse(payload.sub).success
    ) {
      res.status(401).json({
        message: "Token inválido.",
      });
      return;
    }

    res.locals.userId = payload.sub;

    next();
  } catch {
    res.status(401).json({
      message: "Token inválido ou expirado.",
    });
  }
}

// ========================================
// HEALTH
// ========================================

app.get("/api/v1/health", async (_req, res, next) => {
  try {
    await pool.query("SELECT 1");

    return res.json({
      status: "ok",
    });
  } catch (error) {
    next(error);
  }
});

// ========================================
// CADASTRO DE USUÁRIO
// ========================================

app.post("/api/v1/users/sign-up", async (req, res, next) => {
  try {
    const parsed = signUpSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        message:
          "Dados inválidos: nome, e-mail e senha (mínimo 8 caracteres).",
      });
    }

    const { name, email, password } = parsed.data;

    const passwordHash = await bcrypt.hash(password, 12);

    const user: PublicUser = {
      id: randomUUID(),
      name,
      email,
    };

    await pool.query(
      `INSERT INTO users
       (id, name, email, password_hash)
       VALUES ($1, $2, $3, $4)`,
      [user.id, name, email, passwordHash]
    );

    return respondAuth(res, user, 201);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505"
    ) {
      return res.status(409).json({
        message: "Este e-mail já está cadastrado.",
      });
    }

    next(error);
  }
});

// ========================================
// LOGIN
// ========================================

app.post("/api/v1/users/sign-in", async (req, res, next) => {
  try {
    const parsed = signInSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        message: "E-mail ou senha inválidos.",
      });
    }

    const { rows } = await pool.query<
      PublicUser & { password_hash: string }
    >(
      `SELECT id, name, email, password_hash
       FROM users
       WHERE LOWER(email) = $1
       LIMIT 1`,
      [parsed.data.email]
    );

    const user = rows[0];

    if (
      !user ||
      !(await bcrypt.compare(
        parsed.data.password,
        user.password_hash
      ))
    ) {
      return res.status(401).json({
        message: "E-mail ou senha inválidos.",
      });
    }

    return respondAuth(res, {
      id: user.id,
      name: user.name,
      email: user.email,
    });
  } catch (error) {
    next(error);
  }
});

// ========================================
// PERFIL DO USUÁRIO
// ========================================

app.get(
  "/api/v1/users/me",
  requireAuth,
  async (_req, res, next) => {
    try {
      const userId: string = res.locals.userId;

      const { rows } = await pool.query<PublicUser>(
        `SELECT id, name, email
         FROM users
         WHERE id = $1
         LIMIT 1`,
        [userId]
      );

      if (!rows[0]) {
        return res.status(401).json({
          message: "Usuário não encontrado.",
        });
      }

      return res.json(rows[0]);
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// ATIVIDADES — LISTAR
// GET /api/v1/activities
// ========================================

app.get(
  "/api/v1/activities",
  requireAuth,
  async (_req, res, next) => {
    try {
      const userId: string = res.locals.userId;

      const { rows } = await pool.query<Activity>(
        `SELECT ${activityColumns}
         FROM activities
         WHERE user_id = $1
         ORDER BY created_at DESC, id DESC`,
        [userId]
      );

      return res.json(rows);
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// ATIVIDADES — CADASTRAR
// POST /api/v1/activities
// ========================================

app.post(
  "/api/v1/activities",
  requireAuth,
  async (req, res, next) => {
    try {
      const parsed = createActivitySchema.safeParse(
        req.body
      );

      if (!parsed.success) {
        return res.status(400).json({
          message: "Dados da atividade inválidos.",
          errors: parsed.error.flatten(),
        });
      }

      const data = parsed.data;
      const userId: string = res.locals.userId;

      if (
        data.start_date &&
        data.end_date &&
        data.end_date < data.start_date
      ) {
        return res.status(400).json({
          message:
            "A data de término não pode ser anterior à data de início.",
        });
      }

      const id = randomUUID();

      await pool.query(
        `INSERT INTO activities
         (
           id,
           user_id,
           title,
           description,
           start_date,
           end_date,
           status
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          id,
          userId,
          data.title,
          data.description ?? null,
          data.start_date ?? null,
          data.end_date ?? null,
          data.status ?? "active",
        ]
      );

      const { rows } = await pool.query<Activity>(
        `SELECT ${activityColumns}
         FROM activities
         WHERE id = $1 AND user_id = $2`,
        [id, userId]
      );

      return res.status(201).json(rows[0]);
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// ATIVIDADES — CONSULTAR POR ID
// GET /api/v1/activities/:id
// ========================================

app.get(
  "/api/v1/activities/:id",
  requireAuth,
  async (req, res, next) => {
    try {
      const parsedId = uuidSchema.safeParse(req.params.id);

      if (!parsedId.success) {
        return res.status(400).json({
          message: "ID da atividade inválido.",
        });
      }

      const userId: string = res.locals.userId;

      const { rows } = await pool.query<Activity>(
        `SELECT ${activityColumns}
         FROM activities
         WHERE id = $1 AND user_id = $2`,
        [parsedId.data, userId]
      );

      if (!rows[0]) {
        return res.status(404).json({
          message: "Atividade não encontrada.",
        });
      }

      return res.json(rows[0]);
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// ATIVIDADES — EDITAR
// PUT /api/v1/activities/:id
// ========================================

app.put(
  "/api/v1/activities/:id",
  requireAuth,
  async (req, res, next) => {
    try {
      const parsedId = uuidSchema.safeParse(req.params.id);

      if (!parsedId.success) {
        return res.status(400).json({
          message: "ID da atividade inválido.",
        });
      }

      const parsed = updateActivitySchema.safeParse(
        req.body
      );

      if (!parsed.success) {
        return res.status(400).json({
          message: "Dados da atividade inválidos.",
          errors: parsed.error.flatten(),
        });
      }

      const data = parsed.data;
      const userId: string = res.locals.userId;

      const { rows } = await pool.query<Activity>(
        `UPDATE activities
         SET
           title = COALESCE($3, title),
           description = CASE
             WHEN $4 THEN $5
             ELSE description
           END,
           start_date = CASE
             WHEN $6 THEN $7::DATE
             ELSE start_date
           END,
           end_date = CASE
             WHEN $8 THEN $9::DATE
             ELSE end_date
           END,
           status = COALESCE($10, status),
           updated_at = NOW()
         WHERE id = $1
           AND user_id = $2
           AND (
             CASE
               WHEN $6 THEN $7::DATE
               ELSE start_date
             END IS NULL
             OR
             CASE
               WHEN $8 THEN $9::DATE
               ELSE end_date
             END IS NULL
             OR
             CASE
               WHEN $8 THEN $9::DATE
               ELSE end_date
             END >=
             CASE
               WHEN $6 THEN $7::DATE
               ELSE start_date
             END
           )
         RETURNING ${activityColumns}`,
        [
          parsedId.data,
          userId,
          data.title ?? null,
          data.description !== undefined,
          data.description ?? null,
          data.start_date !== undefined,
          data.start_date ?? null,
          data.end_date !== undefined,
          data.end_date ?? null,
          data.status ?? null,
        ]
      );

      if (rows[0]) {
        return res.json(rows[0]);
      }

      // Diferencia ausência de atividade
      // de conflito entre as datas.
      const existing = await pool.query(
        `SELECT id
         FROM activities
         WHERE id = $1 AND user_id = $2`,
        [parsedId.data, userId]
      );

      if (existing.rowCount === 0) {
        return res.status(404).json({
          message: "Atividade não encontrada.",
        });
      }

      return res.status(400).json({
        message:
          "A data de término não pode ser anterior à data de início.",
      });
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// ATIVIDADES — EXCLUIR
// DELETE /api/v1/activities/:id
// ========================================

app.delete(
  "/api/v1/activities/:id",
  requireAuth,
  async (req, res, next) => {
    try {
      const parsedId = uuidSchema.safeParse(req.params.id);

      if (!parsedId.success) {
        return res.status(400).json({
          message: "ID da atividade inválido.",
        });
      }

      const userId: string = res.locals.userId;

      const result = await pool.query(
        `DELETE FROM activities
         WHERE id = $1 AND user_id = $2`,
        [parsedId.data, userId]
      );

      if (result.rowCount === 0) {
        return res.status(404).json({
          message: "Atividade não encontrada.",
        });
      }

      return res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// PARTICIPANTES — LISTAR
// GET /api/v1/activities/:id/participants
// ========================================

app.get(
  "/api/v1/activities/:id/participants",
  requireAuth,
  async (req, res, next) => {
    try {
      const activityId = uuidSchema.safeParse(req.params.id);
      if (!activityId.success) {
        return res.status(400).json({ message: "ID da atividade inválido." });
      }

      const userId: string = res.locals.userId;
      if (!(await userOwnsActivity(activityId.data, userId))) {
        return res.status(404).json({ message: "Atividade não encontrada." });
      }

      const { rows } = await pool.query<Participant>(
        `SELECT ${participantColumns}
         FROM activity_participants p
         JOIN activities a ON a.id = p.activity_id
         WHERE p.activity_id = $1 AND a.user_id = $2
         ORDER BY p.name ASC, p.id ASC`,
        [activityId.data, userId]
      );

      return res.json(rows);
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// PARTICIPANTES — CADASTRAR
// POST /api/v1/activities/:id/participants
// ========================================

app.post(
  "/api/v1/activities/:id/participants",
  requireAuth,
  async (req, res, next) => {
    try {
      const activityId = uuidSchema.safeParse(req.params.id);
      if (!activityId.success) {
        return res.status(400).json({ message: "ID da atividade inválido." });
      }

      const parsed = createParticipantSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Dados do participante inválidos.",
          errors: parsed.error.flatten(),
        });
      }

      if (!validPixData(parsed.data)) {
        return res.status(400).json({
          message: "Informe tipo e chave PIX compatíveis (CPF/CNPJ só números, celular +55, e-mail ou UUID), ou deixe ambos vazios.",
        });
      }

      const userId: string = res.locals.userId;
      const data = parsed.data;
      const { rows } = await pool.query<Participant>(
        `INSERT INTO activity_participants
           (activity_id, name, email, pix_key_type, pix_key, pix_holder_name, pix_city)
         SELECT a.id, $3, $4, $5, $6, $7, $8
         FROM activities a
         WHERE a.id = $1 AND a.user_id = $2
         RETURNING *`,
        [
          activityId.data, userId, data.name, data.email ?? null,
          data.pix_key_type ?? null, data.pix_key ?? null,
          data.pix_holder_name ?? null, data.pix_city ?? null,
        ]
      );

      if (!rows[0]) {
        return res.status(404).json({ message: "Atividade não encontrada." });
      }

      return res.status(201).json(rows[0]);
    } catch (error) {
      if (isUniqueViolation(error)) {
        return res.status(409).json({
          message: "Este e-mail já está cadastrado nesta atividade.",
        });
      }
      next(error);
    }
  }
);

// ========================================
// PARTICIPANTES — CONSULTAR POR ID
// GET /api/v1/activities/:id/participants/:participantId
// ========================================

app.get(
  "/api/v1/activities/:id/participants/:participantId",
  requireAuth,
  async (req, res, next) => {
    try {
      const activityId = uuidSchema.safeParse(req.params.id);
      const participantId = uuidSchema.safeParse(req.params.participantId);
      if (!activityId.success || !participantId.success) {
        return res.status(400).json({ message: "ID inválido." });
      }

      const userId: string = res.locals.userId;
      const { rows } = await pool.query<Participant>(
        `SELECT ${participantColumns}
         FROM activity_participants p
         JOIN activities a ON a.id = p.activity_id
         WHERE p.id = $1 AND p.activity_id = $2 AND a.user_id = $3`,
        [participantId.data, activityId.data, userId]
      );

      if (!rows[0]) {
        return res.status(404).json({ message: "Participante não encontrado." });
      }

      return res.json(rows[0]);
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// PARTICIPANTES — EDITAR
// PUT /api/v1/activities/:id/participants/:participantId
// ========================================

app.put(
  "/api/v1/activities/:id/participants/:participantId",
  requireAuth,
  async (req, res, next) => {
    try {
      const activityId = uuidSchema.safeParse(req.params.id);
      const participantId = uuidSchema.safeParse(req.params.participantId);
      if (!activityId.success || !participantId.success) {
        return res.status(400).json({ message: "ID inválido." });
      }

      const parsed = updateParticipantSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          message: "Dados do participante inválidos.",
          errors: parsed.error.flatten(),
        });
      }

      const userId: string = res.locals.userId;
      const data = parsed.data;
      // Atualização parcial: valida combinação final sem exigir o reenvio
      // dos campos PIX que não foram alterados.
      const existing = await pool.query<Participant>(
        `SELECT ${participantColumns}
         FROM activity_participants p
         JOIN activities a ON a.id = p.activity_id
         WHERE p.id = $1 AND p.activity_id = $2 AND a.user_id = $3`,
        [participantId.data, activityId.data, userId]
      );
      if (!existing.rows[0]) {
        return res.status(404).json({ message: "Participante não encontrado." });
      }
      if (!validPixData({
        pix_key_type: data.pix_key_type !== undefined
          ? data.pix_key_type : existing.rows[0].pix_key_type,
        pix_key: data.pix_key !== undefined
          ? data.pix_key : existing.rows[0].pix_key,
      })) {
        return res.status(400).json({
          message: "Informe tipo e chave PIX compatíveis (CPF/CNPJ só números, celular +55, e-mail ou UUID), ou remova ambos.",
        });
      }

      const { rows } = await pool.query<Participant>(
        `UPDATE activity_participants AS p
         SET name = COALESCE($4, p.name),
             email = CASE WHEN $5::boolean THEN $6::varchar ELSE p.email END,
             pix_key_type = CASE WHEN $7::boolean THEN $8::varchar ELSE p.pix_key_type END,
             pix_key = CASE WHEN $9::boolean THEN $10::varchar ELSE p.pix_key END,
             pix_holder_name = CASE WHEN $11::boolean THEN $12::varchar ELSE p.pix_holder_name END,
             pix_city = CASE WHEN $13::boolean THEN $14::varchar ELSE p.pix_city END,
             updated_at = NOW()
         WHERE p.id = $1
           AND p.activity_id = $2
           AND EXISTS (
             SELECT 1 FROM activities a
             WHERE a.id = p.activity_id AND a.user_id = $3
           )
         RETURNING p.*`,
        [
          participantId.data, activityId.data, userId,
          data.name ?? null,
          data.email !== undefined, data.email ?? null,
          data.pix_key_type !== undefined, data.pix_key_type ?? null,
          data.pix_key !== undefined, data.pix_key ?? null,
          data.pix_holder_name !== undefined, data.pix_holder_name ?? null,
          data.pix_city !== undefined, data.pix_city ?? null,
        ]
      );

      if (!rows[0]) {
        return res.status(404).json({ message: "Participante não encontrado." });
      }

      return res.json(rows[0]);
    } catch (error) {
      if (isUniqueViolation(error)) {
        return res.status(409).json({
          message: "Este e-mail já está cadastrado nesta atividade.",
        });
      }
      next(error);
    }
  }
);

// ========================================
// PARTICIPANTES — EXCLUIR
// DELETE /api/v1/activities/:id/participants/:participantId
// ========================================

app.delete(
  "/api/v1/activities/:id/participants/:participantId",
  requireAuth,
  async (req, res, next) => {
    try {
      const activityId = uuidSchema.safeParse(req.params.id);
      const participantId = uuidSchema.safeParse(req.params.participantId);
      if (!activityId.success || !participantId.success) {
        return res.status(400).json({ message: "ID inválido." });
      }

      const userId: string = res.locals.userId;
      const result = await pool.query(
        `DELETE FROM activity_participants AS p
         WHERE p.id = $1 AND p.activity_id = $2
           AND EXISTS (
             SELECT 1 FROM activities a
             WHERE a.id = p.activity_id AND a.user_id = $3
           )`,
        [participantId.data, activityId.data, userId]
      );

      if (result.rowCount === 0) {
        return res.status(404).json({ message: "Participante não encontrado." });
      }

      return res.status(204).send();
    } catch (error) {
      // Não permitir apagar pagador que possui despesas vinculadas.
      if (
        typeof error === "object" && error !== null &&
        "code" in error && error.code === "23503"
      ) {
        return res.status(409).json({
          message: "Este participante possui despesas vinculadas e não pode ser excluído.",
        });
      }
      next(error);
    }
  }
);

// ========================================
// DESPESAS — LISTAR
// GET /api/v1/activities/:id/expenses
// ========================================

app.get(
  "/api/v1/activities/:id/expenses",
  requireAuth,
  async (req, res, next) => {
    try {
      const activityId = uuidSchema.safeParse(req.params.id);
      if (!activityId.success) {
        return res.status(400).json({ message: "ID da atividade inválido." });
      }

      const userId: string = res.locals.userId;
      if (!(await userOwnsActivity(activityId.data, userId))) {
        return res.status(404).json({ message: "Atividade não encontrada." });
      }

      const { rows } = await pool.query<Expense>(
        `SELECT ${expenseColumns}
         FROM expenses e
         WHERE e.activity_id = $1
         ORDER BY e.expense_date DESC, e.created_at DESC, e.id DESC`,
        [activityId.data]
      );

      return res.json(rows);
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// DESPESAS — CADASTRAR
// POST /api/v1/activities/:id/expenses
// ========================================

app.post(
  "/api/v1/activities/:id/expenses",
  requireAuth,
  async (req, res, next) => {
    const activityId = uuidSchema.safeParse(req.params.id);
    if (!activityId.success) {
      return res.status(400).json({ message: "ID da atividade inválido." });
    }

    const parsed = createExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Dados da despesa inválidos.",
        errors: parsed.error.flatten(),
      });
    }

    const userId: string = res.locals.userId;
    const data = parsed.data;
    const client = await pool.connect().catch((error) => {
      next(error);
      return null;
    });
    if (!client) return;

    try {
      await client.query("BEGIN");

      const owner = await client.query(
        `SELECT 1 FROM activities WHERE id = $1 AND user_id = $2`,
        [activityId.data, userId]
      );
      if (!owner.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ message: "Atividade não encontrada." });
      }

      if (
        data.participant_ids &&
        !(await validateExpenseParticipants(client, activityId.data, data.participant_ids))
      ) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          message: "Os participantes selecionados não pertencem à atividade.",
        });
      }

      // O INSERT só funciona se o pagador pertencer à atividade.
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO expenses (
           activity_id, paid_by_participant_id, description,
           amount, category, expense_date
         )
         SELECT a.id, p.id, $4, $5::numeric, $6, COALESCE($7::date, CURRENT_DATE)
         FROM activities a
         JOIN activity_participants p ON p.activity_id = a.id
         WHERE a.id = $1 AND a.user_id = $2 AND p.id = $3
         RETURNING id`,
        [
          activityId.data, userId, data.paid_by_participant_id,
          data.description, data.amount, data.category ?? "other",
          data.expense_date ?? null,
        ]
      );

      const expenseId = inserted.rows[0]?.id;
      if (!expenseId) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          message: "O pagador informado não pertence a esta atividade.",
        });
      }

      if (data.participant_ids?.length) {
        await replaceExpenseParticipants(client, expenseId, data.participant_ids);
      }

      const result = await client.query<Expense>(
        `SELECT ${expenseColumns} FROM expenses e WHERE e.id = $1`,
        [expenseId]
      );
      await client.query("COMMIT");
      return res.status(201).json(result.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      return next(error);
    } finally {
      client.release();
    }
  }
);

// ========================================
// DESPESAS — CONSULTAR POR ID
// GET /api/v1/activities/:id/expenses/:expenseId
// ========================================

app.get(
  "/api/v1/activities/:id/expenses/:expenseId",
  requireAuth,
  async (req, res, next) => {
    try {
      const activityId = uuidSchema.safeParse(req.params.id);
      const expenseId = uuidSchema.safeParse(req.params.expenseId);
      if (!activityId.success || !expenseId.success) {
        return res.status(400).json({ message: "ID inválido." });
      }

      const userId: string = res.locals.userId;
      const { rows } = await pool.query<Expense>(
        `SELECT ${expenseColumns}
         FROM expenses e
         JOIN activities a ON a.id = e.activity_id
         WHERE e.id = $1 AND e.activity_id = $2 AND a.user_id = $3`,
        [expenseId.data, activityId.data, userId]
      );

      if (!rows[0]) {
        return res.status(404).json({ message: "Despesa não encontrada." });
      }

      return res.json(rows[0]);
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// DESPESAS — EDITAR
// PUT /api/v1/activities/:id/expenses/:expenseId
// ========================================

app.put(
  "/api/v1/activities/:id/expenses/:expenseId",
  requireAuth,
  async (req, res, next) => {
    const activityId = uuidSchema.safeParse(req.params.id);
    const expenseId = uuidSchema.safeParse(req.params.expenseId);
    if (!activityId.success || !expenseId.success) {
      return res.status(400).json({ message: "ID inválido." });
    }

    const parsed = updateExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Dados da despesa inválidos.",
        errors: parsed.error.flatten(),
      });
    }

    const userId: string = res.locals.userId;
    const data = parsed.data;
    const client = await pool.connect().catch((error) => {
      next(error);
      return null;
    });
    if (!client) return;

    try {
      await client.query("BEGIN");

      // Impede a alteração de despesas pertencentes a outros usuários.
      // Bloqueia a despesa durante a atualização dos vínculos.
      const existing = await client.query(
        `SELECT e.id FROM expenses e
         JOIN activities a ON a.id = e.activity_id
         WHERE e.id = $1 AND e.activity_id = $2 AND a.user_id = $3
         FOR UPDATE OF e`,
        [expenseId.data, activityId.data, userId]
      );
      if (!existing.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ message: "Despesa não encontrada." });
      }

      if (
        data.participant_ids &&
        !(await validateExpenseParticipants(client, activityId.data, data.participant_ids))
      ) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          message: "Os participantes selecionados não pertencem à atividade.",
        });
      }

      const updated = await client.query<{ id: string }>(
        `UPDATE expenses AS e
         SET paid_by_participant_id = COALESCE($4::uuid, e.paid_by_participant_id),
             description = COALESCE($5, e.description),
             amount = COALESCE($6::numeric, e.amount),
             category = COALESCE($7, e.category),
             expense_date = COALESCE($8::date, e.expense_date),
             updated_at = NOW()
         WHERE e.id = $1 AND e.activity_id = $2
           AND EXISTS (
             SELECT 1 FROM activities a
             WHERE a.id = e.activity_id AND a.user_id = $3
           )
           AND EXISTS (
             SELECT 1 FROM activity_participants p
             WHERE p.activity_id = e.activity_id
               AND p.id = COALESCE($4::uuid, e.paid_by_participant_id)
           )
         RETURNING e.id`,
        [
          expenseId.data, activityId.data, userId,
          data.paid_by_participant_id ?? null, data.description ?? null,
          data.amount ?? null, data.category ?? null, data.expense_date ?? null,
        ]
      );

      if (!updated.rowCount) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          message: "O pagador informado não pertence a esta atividade.",
        });
      }

      // Omitido: preserva seleção anterior.
      // null: remove seleção e restaura a divisão igualitária.
      if (data.participant_ids !== undefined) {
        await replaceExpenseParticipants(client, expenseId.data, data.participant_ids);
      }

      const result = await client.query<Expense>(
        `SELECT ${expenseColumns} FROM expenses e WHERE e.id = $1`,
        [expenseId.data]
      );
      await client.query("COMMIT");
      return res.json(result.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      return next(error);
    } finally {
      client.release();
    }
  }
);

// ========================================
// DESPESAS — EXCLUIR
// DELETE /api/v1/activities/:id/expenses/:expenseId
// ========================================

app.delete(
  "/api/v1/activities/:id/expenses/:expenseId",
  requireAuth,
  async (req, res, next) => {
    try {
      const activityId = uuidSchema.safeParse(req.params.id);
      const expenseId = uuidSchema.safeParse(req.params.expenseId);
      if (!activityId.success || !expenseId.success) {
        return res.status(400).json({ message: "ID inválido." });
      }

      const userId: string = res.locals.userId;
      const result = await pool.query(
        `DELETE FROM expenses AS e
         WHERE e.id = $1 AND e.activity_id = $2
           AND EXISTS (
             SELECT 1 FROM activities a
             WHERE a.id = e.activity_id AND a.user_id = $3
           )`,
        [expenseId.data, activityId.data, userId]
      );

      if (result.rowCount === 0) {
        return res.status(404).json({ message: "Despesa não encontrada." });
      }

      return res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// DIVISÃO AUTOMÁTICA DE CUSTOS
// GET /api/v1/activities/:id/split
// ========================================

app.get(
  "/api/v1/activities/:id/split",
  requireAuth,
  async (req, res, next) => {
    try {
      const parsedId = uuidSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        return res.status(400).json({ message: "ID da atividade inválido." });
      }

      const activityId = parsedId.data;
      const userId: string = res.locals.userId;
      if (!(await userOwnsActivity(activityId, userId))) {
        return res.status(404).json({ message: "Atividade não encontrada." });
      }

      const participantsResult = await pool.query<{
        id: string;
        name: string;
      }>(
        `SELECT id, name
         FROM activity_participants
         WHERE activity_id = $1
         ORDER BY name ASC, id ASC`,
        [activityId]
      );

      // NULL = despesa antiga / divisão entre todos.
      // UUID[] = divisão somente entre os participantes relacionados.
      const expensesResult = await pool.query<{
        id: string;
        paid_by_participant_id: string;
        amount: string;
        participant_ids: string[] | null;
      }>(
        `SELECT e.id, e.paid_by_participant_id, e.amount,
           (SELECT ARRAY_AGG(ep.participant_id ORDER BY ep.participant_id)
            FROM expense_participants ep
            WHERE ep.expense_id = e.id) AS participant_ids
         FROM expenses e
         WHERE e.activity_id = $1
         ORDER BY e.expense_date ASC, e.id ASC`,
        [activityId]
      );

      const result = calculateSplit(
        participantsResult.rows,
        expensesResult.rows.map((expense) => ({
          id: expense.id,
          paid_by_participant_id: expense.paid_by_participant_id,
          amount: expense.amount,
          participant_ids: expense.participant_ids ?? undefined,
        }))
      );

      // Saldo original permanece preservado em balances / transfers.
      // O saldo pendente desconta os pagamentos registrados.
      const client = await pool.connect();
      let pendingById: Map<string, number>;
      let settlementSummary: { count: string; total: string };

      try {
        // A mesma transação garante uma fotografia consistente
        // dos pagamentos e das despesas para esta resposta.
        await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        pendingById = await getPendingBalancesInCents(client, activityId);
        const summary = await client.query<{ count: string; total: string }>(
          `SELECT COUNT(*)::text AS count,
                  COALESCE(SUM(amount), 0)::text AS total
           FROM settlements
           WHERE activity_id = $1`,
          [activityId]
        );
        settlementSummary = summary.rows[0];
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }

      const pendingBalances = result.balances.map((balance) => ({
        participant_id: balance.participant_id,
        name: balance.name,
        // Positivo: ainda tem a receber; negativo: ainda deve.
        balance: (pendingById.get(balance.participant_id) ?? 0) / 100,
      }));

      // Mesma estratégia determinística usada pelo calculador original.
      const debtors = pendingBalances
        .filter((item) => item.balance < 0)
        .map((item) => ({
          ...item,
          remaining: Math.round(-item.balance * 100),
        }));
      const creditors = pendingBalances
        .filter((item) => item.balance > 0)
        .map((item) => ({
          ...item,
          remaining: Math.round(item.balance * 100),
        }));

      const pendingTransfers: typeof result.transfers = [];
      let debtorIndex = 0;
      let creditorIndex = 0;

      while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
        const debtor = debtors[debtorIndex];
        const creditor = creditors[creditorIndex];
        const cents = Math.min(debtor.remaining, creditor.remaining);

        pendingTransfers.push({
          from_participant_id: debtor.participant_id,
          from_name: debtor.name,
          to_participant_id: creditor.participant_id,
          to_name: creditor.name,
          amount: cents / 100,
        });

        debtor.remaining -= cents;
        creditor.remaining -= cents;
        if (debtor.remaining === 0) debtorIndex++;
        if (creditor.remaining === 0) creditorIndex++;
      }

      return res.json({
        ...result,
        // Novos campos: não alteram o contrato original.
        settlement_count: Number(settlementSummary.count),
        settlements_total: Number(settlementSummary.total),
        pending_balances: pendingBalances,
        pending_transfers: pendingTransfers,
      });
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// ETAPA 11.9.2 — PAGAMENTOS E ACERTOS
// ========================================

const createSettlementSchema = z.object({
  from_participant_id: uuidSchema,
  to_participant_id: uuidSchema,
  amount: expenseAmountSchema,
  note: z.string().trim().max(500).nullable().optional(),
  paid_at: z.string().datetime({ offset: true }).optional(),
}).refine(
  (data) => data.from_participant_id !== data.to_participant_id,
  "O pagador e o recebedor devem ser diferentes."
);

type Settlement = {
  id: string;
  activity_id: string;
  from_participant_id: string;
  from_name: string;
  to_participant_id: string;
  to_name: string;
  amount: string; // PostgreSQL NUMERIC
  paid_at: Date;
  note: string | null;
  created_at: Date;
};

const settlementColumns = `
  s.id, s.activity_id,
  s.from_participant_id, fp.name AS from_name,
  s.to_participant_id, tp.name AS to_name,
  s.amount, s.paid_at, s.note, s.created_at
`;

// Calcula o saldo em centavos, incluindo pagamentos já registrados.
// A função de despesas existente continua intacta.
async function getPendingBalancesInCents(
  client: PoolClient,
  activityId: string
): Promise<Map<string, number>> {
  const participants = await client.query<{ id: string; name: string }>(
    `SELECT id, name FROM activity_participants
     WHERE activity_id = $1 ORDER BY name ASC, id ASC`,
    [activityId]
  );

  const expenses = await client.query<{
    id: string;
    paid_by_participant_id: string;
    amount: string;
    participant_ids: string[] | null;
  }>(
    `SELECT e.id, e.paid_by_participant_id, e.amount,
       (SELECT ARRAY_AGG(ep.participant_id ORDER BY ep.participant_id)
        FROM expense_participants ep
        WHERE ep.expense_id = e.id) AS participant_ids
     FROM expenses e WHERE e.activity_id = $1
     ORDER BY e.expense_date ASC, e.id ASC`,
    [activityId]
  );

  const split = calculateSplit(
    participants.rows,
    expenses.rows.map((expense) => ({
      id: expense.id,
      paid_by_participant_id: expense.paid_by_participant_id,
      amount: expense.amount,
      participant_ids: expense.participant_ids ?? undefined,
    }))
  );

  const balances = new Map(
    split.balances.map((balance) => [
      balance.participant_id,
      Math.round(balance.balance * 100),
    ])
  );

  const settlements = await client.query<{
    from_participant_id: string;
    to_participant_id: string;
    amount: string;
  }>(
    `SELECT from_participant_id, to_participant_id, amount
     FROM settlements WHERE activity_id = $1`,
    [activityId]
  );

  for (const settlement of settlements.rows) {
    const cents = Math.round(Number(settlement.amount) * 100);
    if (!Number.isSafeInteger(cents) || cents <= 0) {
      throw new Error("Pagamento armazenado com valor inválido.");
    }
    // Quem enviou reduziu sua dívida; quem recebeu reduziu seu crédito.
    balances.set(
      settlement.from_participant_id,
      (balances.get(settlement.from_participant_id) ?? 0) + cents
    );
    balances.set(
      settlement.to_participant_id,
      (balances.get(settlement.to_participant_id) ?? 0) - cents
    );
  }

  return balances;
}

// GET /api/v1/activities/:id/settlements — histórico
app.get(
  "/api/v1/activities/:id/settlements",
  requireAuth,
  async (req, res, next) => {
    try {
      const activityId = uuidSchema.safeParse(req.params.id);
      if (!activityId.success) {
        return res.status(400).json({ message: "ID da atividade inválido." });
      }
      const userId: string = res.locals.userId;
      if (!(await userOwnsActivity(activityId.data, userId))) {
        return res.status(404).json({ message: "Atividade não encontrada." });
      }
      const { rows } = await pool.query<Settlement>(
        `SELECT ${settlementColumns}
         FROM settlements s
         JOIN activity_participants fp ON fp.id = s.from_participant_id
         JOIN activity_participants tp ON tp.id = s.to_participant_id
         WHERE s.activity_id = $1
         ORDER BY s.paid_at DESC, s.created_at DESC, s.id DESC`,
        [activityId.data]
      );
      return res.json(rows);
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/activities/:id/settlements — registrar pagamento
app.post(
  "/api/v1/activities/:id/settlements",
  requireAuth,
  async (req, res, next) => {
    const activityId = uuidSchema.safeParse(req.params.id);
    if (!activityId.success) {
      return res.status(400).json({ message: "ID da atividade inválido." });
    }
    const parsed = createSettlementSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Dados do pagamento inválidos.",
        errors: parsed.error.flatten(),
      });
    }

    const client = await pool.connect().catch((error) => {
      next(error);
      return null;
    });
    if (!client) return;

    try {
      await client.query("BEGIN");
      const userId: string = res.locals.userId;

      // Serializa pagamentos concorrentes da mesma atividade.
      const owner = await client.query(
        `SELECT id FROM activities
         WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [activityId.data, userId]
      );
      if (!owner.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ message: "Atividade não encontrada." });
      }

      const data = parsed.data;
      const balances = await getPendingBalancesInCents(client, activityId.data);
      if (
        !balances.has(data.from_participant_id) ||
        !balances.has(data.to_participant_id)
      ) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          message: "Os participantes não pertencem a esta atividade.",
        });
      }

      const fromBalance = balances.get(data.from_participant_id)!;
      const toBalance = balances.get(data.to_participant_id)!;
      const cents = Math.round(data.amount * 100);
      const maxAllowed = Math.min(-fromBalance, toBalance);
      if (fromBalance >= 0 || toBalance <= 0 || cents > maxAllowed) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          message: "O pagamento excede o saldo pendente ou os participantes não são devedor e credor.",
          maximum_amount: Math.max(0, maxAllowed) / 100,
        });
      }

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO settlements (
           id, activity_id, from_participant_id,
           to_participant_id, amount, paid_at, note
         ) VALUES ($1, $2, $3, $4, $5::numeric,
                   COALESCE($6::timestamptz, NOW()), $7)
         RETURNING id`,
        [
          randomUUID(), activityId.data, data.from_participant_id,
          data.to_participant_id, data.amount,
          data.paid_at ?? null, data.note ?? null,
        ]
      );

      const result = await client.query<Settlement>(
        `SELECT ${settlementColumns}
         FROM settlements s
         JOIN activity_participants fp ON fp.id = s.from_participant_id
         JOIN activity_participants tp ON tp.id = s.to_participant_id
         WHERE s.id = $1 AND s.activity_id = $2`,
        [inserted.rows[0].id, activityId.data]
      );
      await client.query("COMMIT");
      return res.status(201).json(result.rows[0]);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      return next(error);
    } finally {
      client.release();
    }
  }
);

// DELETE /api/v1/activities/:id/settlements/:settlementId
// Cancela um pagamento incorreto sem alterar as despesas originais.
app.delete(
  "/api/v1/activities/:id/settlements/:settlementId",
  requireAuth,
  async (req, res, next) => {
    try {
      const activityId = uuidSchema.safeParse(req.params.id);
      const settlementId = uuidSchema.safeParse(req.params.settlementId);
      if (!activityId.success || !settlementId.success) {
        return res.status(400).json({ message: "ID inválido." });
      }

      const userId: string = res.locals.userId;
      const result = await pool.query(
        `DELETE FROM settlements s
         WHERE s.id = $1 AND s.activity_id = $2
           AND EXISTS (
             SELECT 1 FROM activities a
             WHERE a.id = s.activity_id AND a.user_id = $3
           )`,
        [settlementId.data, activityId.data, userId]
      );
      if (result.rowCount === 0) {
        return res.status(404).json({ message: "Pagamento não encontrado." });
      }
      return res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

// ========================================
// ROTA NÃO ENCONTRADA
// ========================================

app.use((_req, res) => {
  return res.status(404).json({
    message: "Rota não encontrada.",
  });
});

// ========================================
// TRATAMENTO DE ERROS
// ========================================

app.use(
  (
    err: Error,
    _req: Request,
    res: Response,
    _next: NextFunction
  ) => {
    console.error(err.message);

    return res.status(500).json({
      message: "Erro interno do servidor.",
    });
  }
);

// ========================================
// INICIAR API
// ========================================

app.listen(port, "0.0.0.0", () => {
  console.log(`API disponível na porta ${port}`);
});
