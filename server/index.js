import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.disable('x-powered-by');
app.set('trust proxy', 1);

// 1. Security Headers (OWASP A05)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    frameguard: { action: 'deny' },
    noSniff: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
  })
);

// 2. Explicit CORS Allowlist (OWASP A01 / A05)
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const err = new Error('CORS origin not allowed');
      err.statusCode = 403;
      err.isCorsError = true;
      return callback(err);
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  })
);

// 3. Body size limit (OWASP A04 / A05)
app.use(express.json({ limit: '16kb' }));

// Security Event Logger (OWASP A09) — logs path without raw query string
function logSecurityEvent(event, req, details = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level: 'SECURITY',
    event,
    ip: req.ip || req.socket?.remoteAddress || 'unknown',
    method: req.method,
    path: req.path,
    userId: req.user?.id || null,
    ...details,
  };
  console.warn(JSON.stringify(entry));
}

// 4. Rate Limiting (OWASP A04 / A07)
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler(req, res) {
    logSecurityEvent('RATE_LIMIT_EXCEEDED', req);
    res.status(429).json({
      error: 'Muitas requisições. Tente novamente mais tarde.',
    });
  },
});

const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler(req, res) {
    logSecurityEvent('WRITE_RATE_LIMIT_EXCEEDED', req);
    res.status(429).json({
      error: 'Limite de operações de escrita excedido. Tente novamente mais tarde.',
    });
  },
});

const seedLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler(req, res) {
    logSecurityEvent('SEED_RATE_LIMIT_EXCEEDED', req);
    res.status(429).json({
      error: 'Limite de requisições excedido para este endpoint.',
    });
  },
});

app.use('/api/', apiLimiter);

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

const hasSupabase =
  Boolean(supabaseUrl) &&
  Boolean(supabaseKey) &&
  !supabaseUrl.includes('seu-projeto.supabase.co') &&
  !supabaseUrl.includes('SEU-PROJECT-REF.supabase.co');

const supabase = hasSupabase ? createClient(supabaseUrl, supabaseKey) : null;

// 5. Supabase JWT Authentication Middleware (OWASP A01 / A07)
async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    logSecurityEvent('AUTH_MISSING_TOKEN', req);
    return res.status(401).json({ error: 'Autenticação obrigatória.' });
  }

  const token = authHeader.slice(7).trim();
  if (!token || token.length > 4096) {
    logSecurityEvent('AUTH_MALFORMED_TOKEN', req);
    return res.status(401).json({ error: 'Token de autenticação inválido.' });
  }

  if (!supabase) {
    logSecurityEvent('AUTH_SERVICE_UNAVAILABLE', req);
    return res.status(401).json({ error: 'Serviço de autenticação não configurado.' });
  }

  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      logSecurityEvent('AUTH_INVALID_TOKEN', req);
      return res.status(401).json({ error: 'Token inválido ou expirado.' });
    }

    const email = String(data.user.email || '').trim().toLowerCase();
    if (!email.endsWith('@sintryo.com')) {
      logSecurityEvent('AUTH_UNAUTHORIZED_DOMAIN', req, { userId: data.user.id });
      return res.status(403).json({ error: 'Domínio de usuário não autorizado.' });
    }

    req.user = { ...data.user, email };
    return next();
  } catch (err) {
    logSecurityEvent('AUTH_VERIFICATION_ERROR', req, { code: err?.code || 'ERR' });
    return res.status(401).json({ error: 'Falha ao validar autenticação.' });
  }
}

// 6. Strict Input Validation & Anti-XSS Sanitization (OWASP A03)
const ALLOWED_SEVERITIES = new Set(['critica', 'alta', 'media', 'baixa']);
const ALLOWED_STATUSES = new Set([
  'em_triagem',
  'aguardando_peca',
  'em_reparo',
  'condenada',
]);
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ASSET_TAG_REGEX = /^[A-Z0-9-]{2,24}$/i;
const DANGEROUS_MARKUP_REGEX =
  /[<>]|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|on[a-z]+\s*=/i;

function hasDangerousMarkup(value) {
  return DANGEROUS_MARKUP_REGEX.test(value);
}

function validateStringField(
  raw,
  fieldName,
  { required = false, min = 1, max = 200, pattern = null } = {}
) {
  if (raw === undefined || raw === null || raw === '') {
    if (required) {
      return { error: `Campo obrigatório inválido: ${fieldName}.` };
    }
    return { value: undefined };
  }

  if (typeof raw !== 'string') {
    return { error: `Campo ${fieldName} deve ser texto.` };
  }

  const trimmed = raw.trim();
  if (hasDangerousMarkup(trimmed)) {
    return {
      error: `Conteúdo inválido em ${fieldName}: tags HTML ou scripts não são permitidos.`,
      isXss: true,
    };
  }

  if (required && trimmed.length === 0) {
    return { error: `Campo obrigatório inválido: ${fieldName}.` };
  }

  if (trimmed.length > 0 && (trimmed.length < min || trimmed.length > max)) {
    return {
      error: `Campo ${fieldName} deve ter entre ${min} e ${max} caracteres.`,
    };
  }

  if (trimmed.length > 0 && pattern && !pattern.test(trimmed)) {
    return { error: `Formato inválido para ${fieldName}.` };
  }

  return { value: trimmed };
}

function validateNonNegativeNumber(raw, fieldName, max = 100000000) {
  if (raw === undefined || raw === null || raw === '') {
    return { value: undefined };
  }
  if (typeof raw === 'boolean' || typeof raw === 'object') {
    return { error: `Campo ${fieldName} deve ser numérico.` };
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > max) {
    return {
      error: `Campo ${fieldName} deve ser um número entre 0 e ${max}.`,
    };
  }
  return { value: num };
}

function validateCreatePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Payload JSON inválido.' };
  }

  const assetTag = validateStringField(body.asset_tag, 'asset_tag', {
    required: true,
    min: 2,
    max: 24,
    pattern: ASSET_TAG_REGEX,
  });
  if (assetTag.error) return assetTag;

  const name = validateStringField(body.name, 'name', {
    required: true,
    min: 2,
    max: 120,
  });
  if (name.error) return name;

  const category = validateStringField(body.category ?? 'Usinagem', 'category', {
    required: true,
    min: 1,
    max: 60,
  });
  if (category.error) return category;

  const sector = validateStringField(
    body.sector ?? 'Galpão Principal',
    'sector',
    { required: true, min: 1, max: 80 }
  );
  if (sector.error) return sector;

  const defectSummary = validateStringField(
    body.defect_summary,
    'defect_summary',
    { required: true, min: 3, max: 200 }
  );
  if (defectSummary.error) return defectSummary;

  const defectDetails = validateStringField(
    body.defect_details ?? '',
    'defect_details',
    { required: false, min: 0, max: 2000 }
  );
  if (defectDetails.error) return defectDetails;

  const severity = body.severity ?? 'media';
  if (typeof severity !== 'string' || !ALLOWED_SEVERITIES.has(severity)) {
    return { error: 'Valor inválido para severity.' };
  }

  const status = body.status ?? 'em_triagem';
  if (typeof status !== 'string' || !ALLOWED_STATUSES.has(status)) {
    return { error: 'Valor inválido para status.' };
  }

  const downtime = validateNonNegativeNumber(
    body.downtime_hours ?? 0,
    'downtime_hours',
    100000
  );
  if (downtime.error) return downtime;

  const cost = validateNonNegativeNumber(
    body.estimated_cost ?? 0,
    'estimated_cost',
    100000000
  );
  if (cost.error) return cost;

  return {
    data: {
      asset_tag: assetTag.value.toUpperCase(),
      name: name.value,
      category: category.value,
      sector: sector.value,
      defect_summary: defectSummary.value,
      defect_details: defectDetails.value ?? '',
      severity,
      status,
      downtime_hours: downtime.value ?? 0,
      estimated_cost: cost.value ?? 0,
    },
  };
}

function validatePatchPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Payload JSON inválido.' };
  }

  const updates = {};

  if ('asset_tag' in body) {
    const r = validateStringField(body.asset_tag, 'asset_tag', {
      required: true,
      min: 2,
      max: 24,
      pattern: ASSET_TAG_REGEX,
    });
    if (r.error) return r;
    updates.asset_tag = r.value.toUpperCase();
  }

  if ('name' in body) {
    const r = validateStringField(body.name, 'name', {
      required: true,
      min: 2,
      max: 120,
    });
    if (r.error) return r;
    updates.name = r.value;
  }

  if ('category' in body) {
    const r = validateStringField(body.category, 'category', {
      required: true,
      min: 1,
      max: 60,
    });
    if (r.error) return r;
    updates.category = r.value;
  }

  if ('sector' in body) {
    const r = validateStringField(body.sector, 'sector', {
      required: true,
      min: 1,
      max: 80,
    });
    if (r.error) return r;
    updates.sector = r.value;
  }

  if ('defect_summary' in body) {
    const r = validateStringField(body.defect_summary, 'defect_summary', {
      required: true,
      min: 3,
      max: 200,
    });
    if (r.error) return r;
    updates.defect_summary = r.value;
  }

  if ('defect_details' in body) {
    const r = validateStringField(body.defect_details, 'defect_details', {
      required: false,
      min: 0,
      max: 2000,
    });
    if (r.error) return r;
    updates.defect_details = r.value ?? '';
  }

  if ('severity' in body) {
    if (
      typeof body.severity !== 'string' ||
      !ALLOWED_SEVERITIES.has(body.severity)
    ) {
      return { error: 'Valor inválido para severity.' };
    }
    updates.severity = body.severity;
  }

  if ('status' in body) {
    if (typeof body.status !== 'string' || !ALLOWED_STATUSES.has(body.status)) {
      return { error: 'Valor inválido para status.' };
    }
    updates.status = body.status;
  }

  if ('downtime_hours' in body) {
    const r = validateNonNegativeNumber(
      body.downtime_hours,
      'downtime_hours',
      100000
    );
    if (r.error) return r;
    updates.downtime_hours = r.value;
  }

  if ('estimated_cost' in body) {
    const r = validateNonNegativeNumber(
      body.estimated_cost,
      'estimated_cost',
      100000000
    );
    if (r.error) return r;
    updates.estimated_cost = r.value;
  }

  if (Object.keys(updates).length === 0) {
    return { error: 'Nenhum campo válido informado para atualização.' };
  }

  updates.updated_at = new Date().toISOString();
  return { data: updates };
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'sintryo-defective-inventory-api',
  });
});

app.get('/api/machines', requireAuth, async (req, res) => {
  const { severity, status, search } = req.query;

  if (severity !== undefined && severity !== 'todas') {
    if (typeof severity !== 'string' || !ALLOWED_SEVERITIES.has(severity)) {
      logSecurityEvent('VALIDATION_FAILED', req, { field: 'severity' });
      return res.status(400).json({ error: 'Filtro severity inválido.' });
    }
  }

  if (status !== undefined && status !== 'todos') {
    if (typeof status !== 'string' || !ALLOWED_STATUSES.has(status)) {
      logSecurityEvent('VALIDATION_FAILED', req, { field: 'status' });
      return res.status(400).json({ error: 'Filtro status inválido.' });
    }
  }

  let normalizedSearch = '';
  if (search !== undefined) {
    if (typeof search !== 'string' || search.length > 100) {
      logSecurityEvent('VALIDATION_FAILED', req, { field: 'search' });
      return res.status(400).json({ error: 'Parâmetro search inválido.' });
    }
    if (hasDangerousMarkup(search)) {
      logSecurityEvent('XSS_PAYLOAD_REJECTED', req, { field: 'search' });
      return res.status(400).json({
        error: 'Conteúdo inválido: tags HTML ou scripts não são permitidos.',
      });
    }
    normalizedSearch = search.trim().toLowerCase();
  }

  let query = supabase
    .from('defective_machines')
    .select('*')
    .order('reported_at', { ascending: false });

  if (severity && severity !== 'todas') query = query.eq('severity', severity);
  if (status && status !== 'todos') query = query.eq('status', status);

  const { data, error } = await query;
  if (error) {
    logSecurityEvent('DB_QUERY_ERROR', req, { code: error.code || 'DB_ERR' });
    return res.status(500).json({ error: 'Erro ao consultar máquinas.' });
  }

  const filtered = normalizedSearch
    ? data.filter((m) => {
        return (
          m.name.toLowerCase().includes(normalizedSearch) ||
          m.asset_tag.toLowerCase().includes(normalizedSearch) ||
          m.defect_summary.toLowerCase().includes(normalizedSearch) ||
          m.sector.toLowerCase().includes(normalizedSearch)
        );
      })
    : data;

  return res.json({ data: filtered, mode: 'supabase' });
});

app.post('/api/machines', writeLimiter, requireAuth, async (req, res) => {
  const validation = validateCreatePayload(req.body);
  if (validation.error) {
    logSecurityEvent(
      validation.isXss ? 'XSS_PAYLOAD_REJECTED' : 'VALIDATION_FAILED',
      req
    );
    return res.status(400).json({ error: validation.error });
  }

  const payload = {
    ...validation.data,
    reported_by: req.user.email,
  };

  const { data, error } = await supabase
    .from('defective_machines')
    .insert(payload)
    .select()
    .single();

  if (error) {
    logSecurityEvent('DB_INSERT_ERROR', req, { code: error.code || 'DB_ERR' });
    if (error.code === '23505') {
      return res
        .status(409)
        .json({ error: 'Já existe uma máquina cadastrada com este asset_tag.' });
    }
    return res.status(400).json({ error: 'Não foi possível cadastrar a máquina.' });
  }

  logSecurityEvent('MACHINE_CREATED', req, { machineId: data.id });
  return res.status(201).json({ data });
});

app.patch('/api/machines/:id', writeLimiter, requireAuth, async (req, res) => {
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) {
    logSecurityEvent('VALIDATION_FAILED', req, { field: 'id' });
    return res.status(400).json({ error: 'Identificador inválido.' });
  }

  const validation = validatePatchPayload(req.body);
  if (validation.error) {
    logSecurityEvent(
      validation.isXss ? 'XSS_PAYLOAD_REJECTED' : 'VALIDATION_FAILED',
      req
    );
    return res.status(400).json({ error: validation.error });
  }

  // Ownership check (OWASP A01 - IDOR protection even with service role key)
  const { data: existing, error: fetchError } = await supabase
    .from('defective_machines')
    .select('id, reported_by')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) {
    logSecurityEvent('DB_QUERY_ERROR', req, { code: fetchError.code || 'DB_ERR' });
    return res.status(500).json({ error: 'Erro ao verificar registro.' });
  }
  if (!existing) {
    return res.status(404).json({ error: 'Máquina não encontrada.' });
  }
  if (String(existing.reported_by || '').toLowerCase() !== req.user.email) {
    logSecurityEvent('IDOR_UPDATE_BLOCKED', req, { machineId: id });
    return res
      .status(403)
      .json({ error: 'Você não tem permissão para alterar este registro.' });
  }

  const { data, error } = await supabase
    .from('defective_machines')
    .update(validation.data)
    .eq('id', id)
    .eq('reported_by', existing.reported_by)
    .select()
    .single();

  if (error) {
    logSecurityEvent('DB_UPDATE_ERROR', req, { code: error.code || 'DB_ERR' });
    return res.status(400).json({ error: 'Não foi possível atualizar a máquina.' });
  }

  logSecurityEvent('MACHINE_UPDATED', req, { machineId: id });
  return res.json({ data });
});

app.delete('/api/machines/:id', writeLimiter, requireAuth, async (req, res) => {
  const { id } = req.params;
  if (!UUID_REGEX.test(id)) {
    logSecurityEvent('VALIDATION_FAILED', req, { field: 'id' });
    return res.status(400).json({ error: 'Identificador inválido.' });
  }

  // Ownership check (OWASP A01 - IDOR protection even with service role key)
  const { data: existing, error: fetchError } = await supabase
    .from('defective_machines')
    .select('id, reported_by')
    .eq('id', id)
    .maybeSingle();

  if (fetchError) {
    logSecurityEvent('DB_QUERY_ERROR', req, { code: fetchError.code || 'DB_ERR' });
    return res.status(500).json({ error: 'Erro ao verificar registro.' });
  }
  if (!existing) {
    return res.status(404).json({ error: 'Máquina não encontrada.' });
  }
  if (String(existing.reported_by || '').toLowerCase() !== req.user.email) {
    logSecurityEvent('IDOR_DELETE_BLOCKED', req, { machineId: id });
    return res
      .status(403)
      .json({ error: 'Você não tem permissão para remover este registro.' });
  }

  const { error } = await supabase
    .from('defective_machines')
    .delete()
    .eq('id', id)
    .eq('reported_by', existing.reported_by);

  if (error) {
    logSecurityEvent('DB_DELETE_ERROR', req, { code: error.code || 'DB_ERR' });
    return res.status(400).json({ error: 'Não foi possível remover a máquina.' });
  }

  logSecurityEvent('MACHINE_DELETED', req, { machineId: id });
  return res.json({ ok: true });
});

app.post('/api/seed-test-user', seedLimiter, requireAuth, async (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    logSecurityEvent('SEED_BLOCKED_IN_PRODUCTION', req);
    return res.status(403).json({ error: 'Operação não permitida em produção.' });
  }

  const userRole = req.user.user_metadata?.role || req.user.app_metadata?.role;
  if (userRole !== 'gestor_defeitos' && userRole !== 'admin') {
    logSecurityEvent('SEED_FORBIDDEN_ROLE', req);
    return res
      .status(403)
      .json({ error: 'Permissão insuficiente para executar seed.' });
  }

  if (!supabase || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return res.status(400).json({
      error:
        'Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env para criar o usuário no Supabase Auth.',
    });
  }

  const seedPassword = process.env.SEED_TEST_USER_PASSWORD;
  if (!seedPassword) {
    return res.status(400).json({
      error: 'Configure SEED_TEST_USER_PASSWORD no .env para executar o seed.',
    });
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email: 'inventario@sintryo.com',
    password: seedPassword,
    email_confirm: true,
    user_metadata: {
      name: 'Operador Inventário Sintryo',
      role: 'gestor_defeitos',
    },
  });

  if (error && !error.message.toLowerCase().includes('already')) {
    logSecurityEvent('SEED_USER_ERROR', req, { code: error.code || 'AUTH_ERR' });
    return res.status(400).json({ error: 'Não foi possível criar o usuário de teste.' });
  }

  logSecurityEvent('SEED_TEST_USER_EXECUTED', req);
  return res.json({
    ok: true,
    email: 'inventario@sintryo.com',
    userId: data?.user?.id || null,
  });
});

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Rota não encontrada.' });
});

// Global safe error handler (OWASP A05 / A09)
app.use((err, req, res, _next) => {
  if (err?.isCorsError) {
    logSecurityEvent('CORS_ORIGIN_BLOCKED', req, {
      origin: req.headers.origin || 'unknown',
    });
    return res.status(403).json({ error: 'Origem não permitida.' });
  }

  if (err?.type === 'entity.too.large') {
    logSecurityEvent('PAYLOAD_TOO_LARGE', req);
    return res.status(413).json({ error: 'Payload excede o limite permitido.' });
  }

  if (err instanceof SyntaxError && err?.status === 400 && 'body' in err) {
    logSecurityEvent('MALFORMED_JSON', req);
    return res.status(400).json({ error: 'JSON malformado.' });
  }

  logSecurityEvent('UNHANDLED_SERVER_ERROR', req, {
    code: err?.code || 'INTERNAL_ERROR',
  });
  return res.status(500).json({ error: 'Erro interno do servidor.' });
});

app.listen(PORT, () => {
  console.log(
    `[Sintryo API] Rodando em http://localhost:${PORT} (modo: ${
      hasSupabase ? 'Supabase' : 'Memória Local'
    })`
  );
});
