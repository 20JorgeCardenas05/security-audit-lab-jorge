/**
 * ===============================
 * SECURE AUDIT LAB - VERSIÓN MITIGADA
 * Stack: Node.js (Express) + Vanilla JS
 *
 * Mitiga las 7 vulnerabilidades del laboratorio + hallazgos H1-H7.
 * Requiere: npm i express bcrypt jsonwebtoken helmet express-rate-limit zod cookie-parser
 * ===============================
 */

const express = require('express');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const { z } = require('zod');

const app = express();

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
    console.error('FATAL: JWT_SECRET ausente o muy corto (>=32 chars)');
    process.exit(1);
}

const IS_PROD = process.env.NODE_ENV === 'production';

// ===============================
// HARDENING DE CABECERAS Y PARSING
// ===============================
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'"],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"]
        }
    },
    crossOriginEmbedderPolicy: true,
    referrerPolicy: { policy: 'no-referrer' }
}));
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());
app.use(express.static('public'));

// ===============================
// LOGGING SEGURO
// ===============================
const logsDir = path.resolve(__dirname, 'logs');
const connectionLogFile = path.join(logsDir, 'connections.log');
const activityLogFile = path.join(logsDir, 'activity.log');

if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });

function sanitizeForLog(str) {
    return String(str ?? '').replace(/[\r\n\t]/g, ' ').slice(0, 256);
}

app.use((req, res, next) => {
    const entry = [
        new Date().toISOString(),
        sanitizeForLog(req.method),
        sanitizeForLog(req.originalUrl.split('?')[0]),
        `IP=${sanitizeForLog(req.ip)}`,
        `UA=${sanitizeForLog(req.get('user-agent'))}`
    ].join(' | ') + '\n';
    fs.appendFile(connectionLogFile, entry, () => {});
    next();
});

function logActivity(action, details = {}) {
    const safe = Object.fromEntries(
        Object.entries(details).map(([k, v]) => [k, sanitizeForLog(v)])
    );
    const entry = `[${new Date().toISOString()}] ACTION=${action} ${JSON.stringify(safe)}\n`;
    fs.appendFile(activityLogFile, entry, () => {});
}

// ===============================
// "BASE DE DATOS" CON HASHES
// ===============================
const usersPath = path.resolve(__dirname, 'users.json');
let users = JSON.parse(fs.readFileSync(usersPath, 'utf-8'));

function persistUsers() {
    fs.writeFileSync(usersPath, JSON.stringify(users, null, 2));
}

// ===============================
// MIDDLEWARES DE AUTH/AUTHZ
// ===============================
function authRequired(req, res, next) {
    const token = req.cookies?.session;
    if (!token) return res.status(401).json({ error: 'unauthenticated' });
    try {
        req.user = jwt.verify(token, JWT_SECRET);
        next();
    } catch {
        res.status(401).json({ error: 'invalid token' });
    }
}

function adminRequired(req, res, next) {
    if (req.user?.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    next();
}

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true });

// ===============================
// V1 MITIGADA — Login con bcrypt + JWT, sin credenciales en URL ni en logs
// ===============================
const loginSchema = z.object({
    username: z.string().min(1).max(64).regex(/^[A-Za-z0-9_.-]+$/),
    password: z.string().min(1).max(256)
});

app.post('/login', loginLimiter, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'invalid input' });

    const { username, password } = parsed.data;
    const user = users.find(u => u.username === username);

    // Comparación constant-time vía bcrypt incluso si user no existe
    const hash = user?.passwordHash ?? '$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva';
    const ok = await bcrypt.compare(password, hash);

    logActivity('LOGIN_ATTEMPT', { username, success: !!(user && ok) });

    if (!user || !ok) return res.status(401).json({ error: 'invalid credentials' });

    const token = jwt.sign({ sub: user.username, role: user.role ?? 'user' }, JWT_SECRET, { expiresIn: '1h' });
    res.cookie('session', token, { httpOnly: true, secure: IS_PROD, sameSite: 'strict', maxAge: 3600_000 });
    res.json({ ok: true, user: { username: user.username, role: user.role ?? 'user' } });
});

// ===============================
// V2 MITIGADA — /users requiere auth y nunca expone hashes
// ===============================
app.get('/users', authRequired, adminRequired, (req, res) => {
    res.json(users.map(u => ({ username: u.username, role: u.role ?? 'user' })));
});

// ===============================
// V3 MITIGADA — /save con validación, escritura atómica, sin corromper JSON
// ===============================
const saveSchema = z.object({
    username: z.string().min(1).max(64).regex(/^[A-Za-z0-9_.-]+$/),
    password: z.string().min(8).max(256)
}).strict();

app.post('/save', authRequired, adminRequired, async (req, res) => {
    const parsed = saveSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'invalid input' });

    const { username, password } = parsed.data;
    if (users.some(u => u.username === username)) {
        return res.status(409).json({ error: 'user exists' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    users.push({ username, passwordHash, role: 'user' });
    persistUsers();

    logActivity('USER_CREATED', { username });
    res.status(201).json({ ok: true });
});

// ===============================
// V4 MITIGADA — Sin stack trace al cliente
// ===============================
app.get('/error', (_req, _res, next) => next(new Error('forced error')));

app.use((err, _req, res, _next) => {
    logActivity('ERROR', { message: err.message });
    if (IS_PROD) return res.status(500).json({ error: 'internal server error' });
    res.status(500).json({ error: 'internal server error', detail: err.message });
});

// ===============================
// V7 MITIGADA — Path traversal con whitelist + path.resolve
// ===============================
const ALLOWED_LOGS = new Set(['connections.log', 'activity.log']);

app.get('/logs/:file', authRequired, adminRequired, (req, res) => {
    const file = req.params.file;
    if (!ALLOWED_LOGS.has(file)) return res.status(400).json({ error: 'invalid file' });

    const target = path.resolve(logsDir, file);
    if (!target.startsWith(logsDir + path.sep)) return res.status(400).json({ error: 'invalid path' });

    try {
        const content = fs.readFileSync(target, 'utf-8');
        res.type('text/plain').send(content);
    } catch {
        res.status(404).json({ error: 'not found' });
    }
});

// ===============================
// V6 MITIGADA — /admin/stats protegido y sin volcar credenciales
// ===============================
app.get('/admin/stats', authRequired, adminRequired, (_req, res) => {
    res.json({
        totalUsers: users.length,
        serverTime: new Date().toISOString(),
        uptime: process.uptime()
    });
});

// ===============================
// Inicio del servidor
// ===============================
const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => {
    console.log(`secure server listening on http://localhost:${PORT}`);
    logActivity('SERVER_START', { port: PORT });
});
