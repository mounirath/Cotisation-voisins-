import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  UPLOADS_DIR,
  addAudit,
  computeUnitStatus,
  createId,
  ensureDirectories,
  generateAccessKey,
  generateTenantPassword,
  getDb,
  hashPassword,
  safeEqualStrings,
  safeExternalUrl,
  sanitizeUnitForTenant,
  saveDb,
  todayIso,
  unitIdFromLot,
  verifyAccessKey,
  verifyPassword,
  type AnnouncementCategory,
  type ExpenseCategory,
  type ExpenseKind,
  type PlannedStatus,
} from './server/store.ts';

dotenv.config();
ensureDirectories();

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface SessionPayload {
  id: string; // 'admin' or 'lot_01'..'lot_40'
  role: 'admin' | 'tenant';
  name: string;
  lotNumber: number; // 0 for admin, 1..40 for tenant
  exp: number;
}

function signToken(payload: Omit<SessionPayload, 'exp'>): string {
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string | undefined): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (!safeEqualStrings(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    if (parsed.role !== 'admin' && parsed.role !== 'tenant') return null;
    return parsed;
  } catch {
    return null;
  }
}

function extractBearer(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return undefined;
  return auth.slice(7).trim();
}

interface AuthedRequest extends Request {
  session?: SessionPayload;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const session = verifyToken(extractBearer(req));
  if (!session) {
    res.status(401).json({ error: 'Session expirée ou non authentifiée.' });
    return;
  }
  req.session = session;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (req.session?.role !== 'admin') {
      res.status(403).json({ error: 'Accès réservé à l’administration.' });
      return;
    }
    next();
  });
}

function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_USERNAME?.trim() && process.env.ADMIN_PASSWORD?.trim());
}

// Validate image magic bytes to prevent disguised HTML/SVG/JS uploads
function detectImageExtension(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // GIF
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return { ext: 'gif', mime: 'image/gif' };
  }
  // WebP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
});

const app = express();
app.use(express.json({ limit: '1mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface ConnectedClient {
  ws: WebSocket;
  session: SessionPayload | null;
}
const wsClients = new Set<ConnectedClient>();

function broadcastAll(event: Record<string, unknown>) {
  const payload = JSON.stringify(event);
  for (const client of wsClients) {
    if (client.session && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function sendToUsers(ids: string[], event: Record<string, unknown>) {
  const targetSet = new Set(ids);
  const payload = JSON.stringify(event);
  for (const client of wsClients) {
    if (client.session && targetSet.has(client.session.id) && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function getPresenceList() {
  const map = new Map<string, { id: string; name: string; role: 'admin' | 'tenant'; lotNumber: number }>();
  for (const c of wsClients) {
    if (c.session && c.ws.readyState === WebSocket.OPEN) {
      map.set(c.session.id, {
        id: c.session.id,
        name: c.session.name,
        role: c.session.role,
        lotNumber: c.session.lotNumber,
      });
    }
  }
  return Array.from(map.values());
}

function broadcastPresence() {
  broadcastAll({ type: 'presence:update', online: getPresenceList() });
}

wss.on('connection', (ws) => {
  const client: ConnectedClient = { ws, session: null };
  wsClients.add(client);

  const authTimer = setTimeout(() => {
    if (!client.session) {
      ws.close(4001, 'Authentication timeout');
    }
  }, 10000);

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as { type?: string; token?: string };
      if (msg.type === 'auth') {
        const session = verifyToken(msg.token);
        if (!session) {
          ws.send(JSON.stringify({ type: 'auth:error', message: 'Token invalide' }));
          ws.close(4003, 'Unauthorized');
          return;
        }
        client.session = session;
        clearTimeout(authTimer);
        ws.send(
          JSON.stringify({
            type: 'auth:ok',
            user: {
              id: session.id,
              role: session.role,
              name: session.name,
              lotNumber: session.lotNumber,
            },
            online: getPresenceList(),
          })
        );
        broadcastPresence();
      }
    } catch {
      // Ignore malformed frame
    }
  });

  ws.on('close', () => {
    clearTimeout(authTimer);
    wsClients.delete(client);
    if (client.session) broadcastPresence();
  });
});

// ========================
// AUTH ROUTES
// ========================
app.get('/api/auth/status', (_req, res) => {
  const db = getDb();
  const envConfigured = isEnvAdminConfigured();
  const claimed = Boolean(db.adminCredentials);
  res.json({
    adminSetupRequired: !envConfigured && !claimed,
    envOverrideActive: envConfigured,
    condoName: db.settings.name,
    heroImageUrl: safeExternalUrl(db.settings.heroImageUrl || ''),
  });
});

// One-time bootstrap route for Admin credentials when env vars are unset
app.post('/api/auth/admin/setup', (req, res) => {
  const db = getDb();
  if (isEnvAdminConfigured() || db.adminCredentials) {
    res.status(409).json({ error: 'Le compte administrateur est déjà configuré.' });
    return;
  }
  const username = String(req.body?.username || '').trim().slice(0, 60);
  const password = String(req.body?.password || '');
  if (!username || username.length < 3 || !/^[a-zA-Z0-9_.-]+$/.test(username)) {
    res.status(400).json({ error: 'Identifiant invalide (3 à 60 caractères alphanumériques).' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères.' });
    return;
  }
  db.adminCredentials = {
    username,
    password: hashPassword(password),
    updatedAt: new Date().toISOString(),
  };
  addAudit(db, username, 'admin_setup', 'settings', 'admin', `Activation initiale du compte administrateur (${username}).`);
  saveDb(db);

  const token = signToken({ id: 'admin', role: 'admin', name: db.settings.syndicName || 'Administration', lotNumber: 0 });
  res.status(201).json({
    token,
    user: { id: 'admin', role: 'admin', name: db.settings.syndicName || 'Administration', username, lotNumber: 0 },
  });
});

app.post('/api/auth/admin/login', (req, res) => {
  const db = getDb();
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!username || !password) {
    res.status(400).json({ error: 'Identifiant et mot de passe requis.' });
    return;
  }

  let valid = false;
  if (isEnvAdminConfigured()) {
    const envUser = process.env.ADMIN_USERNAME!.trim();
    const envPass = process.env.ADMIN_PASSWORD!.trim();
    valid = safeEqualStrings(username, envUser) && safeEqualStrings(password, envPass);
  } else if (db.adminCredentials) {
    valid =
      safeEqualStrings(username, db.adminCredentials.username) &&
      verifyPassword(password, db.adminCredentials.password);
  } else {
    res.status(412).json({ error: 'Veuillez d’abord initialiser le mot de passe administrateur.' });
    return;
  }

  if (!valid) {
    res.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' });
    return;
  }

  const token = signToken({
    id: 'admin',
    role: 'admin',
    name: db.settings.syndicName || 'Administration',
    lotNumber: 0,
  });
  res.json({
    token,
    user: {
      id: 'admin',
      role: 'admin',
      name: db.settings.syndicName || 'Administration',
      username,
      lotNumber: 0,
    },
  });
});

app.post('/api/auth/admin/credentials', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  if (isEnvAdminConfigured()) {
    res.status(409).json({
      error: 'Les identifiants administrateur sont définis par les variables d’environnement (ADMIN_USERNAME / ADMIN_PASSWORD). Modifiez-les dans les secrets du serveur.',
    });
    return;
  }
  const currentPassword = String(req.body?.currentPassword || '');
  const newUsername = String(req.body?.newUsername || '').trim().slice(0, 60);
  const newPassword = String(req.body?.newPassword || '');

  if (!db.adminCredentials || !verifyPassword(currentPassword, db.adminCredentials.password)) {
    res.status(403).json({ error: 'Mot de passe actuel incorrect.' });
    return;
  }
  if (!newUsername || newUsername.length < 3 || !/^[a-zA-Z0-9_.-]+$/.test(newUsername)) {
    res.status(400).json({ error: 'Nouvel identifiant invalide.' });
    return;
  }
  if (newPassword && newPassword.length < 6) {
    res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 6 caractères.' });
    return;
  }

  db.adminCredentials = {
    username: newUsername,
    password: newPassword ? hashPassword(newPassword) : db.adminCredentials.password,
    updatedAt: new Date().toISOString(),
  };
  addAudit(db, newUsername, 'update_admin_credentials', 'settings', 'admin', `Identifiants administrateur mis à jour (${newUsername}).`);
  saveDb(db);
  res.json({ ok: true, username: newUsername });
});

// Tenant / Neighbor Registration & Login (Lot #1 to #40)
app.post('/api/auth/tenant/register', (req, res) => {
  const db = getDb();
  const lotNumber = Math.floor(Number(req.body?.lotNumber));
  const fullName = String(req.body?.fullName || '').trim().slice(0, 120);
  const phone = String(req.body?.phone || '').trim().slice(0, 40);
  const password = String(req.body?.password || '');
  const accessKey = String(req.body?.accessKey || '').trim();

  if (!Number.isFinite(lotNumber) || lotNumber < 1 || lotNumber > 40) {
    res.status(400).json({ error: 'Numéro de lot invalide (1 à 40).' });
    return;
  }
  if (!accessKey) {
    res.status(400).json({ error: 'Veuillez saisir la clé d’accès remise par l’administration.' });
    return;
  }
  if (password.length < 4) {
    res.status(400).json({ error: 'Le mot de passe doit contenir au moins 4 caractères.' });
    return;
  }

  const unit = db.units.find((u) => u.lotNumber === lotNumber);
  if (!unit) {
    res.status(404).json({ error: 'Lot introuvable.' });
    return;
  }
  if (unit.tenantPasswordHash) {
    res.status(409).json({
      error: `Le lot #${lotNumber} a déjà un mot de passe activé. Connectez-vous ou demandez à l’administration de le réinitialiser.`,
    });
    return;
  }
  if (!unit.accessKeyHash || unit.accessKeyStatus !== 'active') {
    res.status(403).json({
      error: `Aucune clé d’accès active pour le lot #${lotNumber}. Demandez une clé à l’administration.`,
    });
    return;
  }
  if (!verifyAccessKey(accessKey, unit.accessKeyHash)) {
    res.status(403).json({
      error: `Clé d’accès invalide pour le lot #${lotNumber}.`,
    });
    return;
  }

  const now = new Date().toISOString();
  unit.tenantPasswordHash = hashPassword(password);
  unit.accessKeyStatus = 'used';
  unit.accessKeyUsedAt = now;
  if (fullName) unit.ownerName = fullName;
  if (phone) unit.phone = phone;
  unit.updatedAt = now;
  addAudit(db, `lot_${lotNumber}`, 'tenant_register', 'unit', unit.unitId, `Activation session locataire Lot #${lotNumber} (${unit.ownerName}) avec clé d’accès.`);
  saveDb(db);

  const token = signToken({
    id: unit.unitId,
    role: 'tenant',
    name: `${unit.ownerName} (#${lotNumber})`,
    lotNumber,
  });
  res.status(201).json({
    token,
    user: { id: unit.unitId, role: 'tenant', name: unit.ownerName, lotNumber },
  });
});

app.post('/api/auth/tenant/login', (req, res) => {
  const db = getDb();
  const lotNumber = Math.floor(Number(req.body?.lotNumber));
  const password = String(req.body?.password || '');
  if (!Number.isFinite(lotNumber) || lotNumber < 1 || lotNumber > 40 || !password) {
    res.status(400).json({ error: 'Numéro de lot (1–40) et mot de passe requis.' });
    return;
  }
  const unit = db.units.find((u) => u.lotNumber === lotNumber);
  if (!unit || !unit.tenantPasswordHash) {
    res.status(404).json({
      error: `Aucune session activée pour le lot #${lotNumber}. Cliquez sur « Activer mon lot » pour créer votre mot de passe.`,
    });
    return;
  }
  if (!verifyPassword(password, unit.tenantPasswordHash)) {
    res.status(401).json({ error: 'Mot de passe incorrect.' });
    return;
  }

  const token = signToken({
    id: unit.unitId,
    role: 'tenant',
    name: `${unit.ownerName} (#${lotNumber})`,
    lotNumber,
  });
  res.json({
    token,
    user: { id: unit.unitId, role: 'tenant', name: unit.ownerName, lotNumber },
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  res.json({
    user: req.session,
    adminUsername: req.session?.role === 'admin'
      ? (isEnvAdminConfigured() ? process.env.ADMIN_USERNAME : db.adminCredentials?.username || '')
      : undefined,
    envOverrideActive: req.session?.role === 'admin' ? isEnvAdminConfigured() : undefined,
  });
});

// ========================
// SAFE PHOTO UPLOAD ROUTE
// ========================
app.post('/api/uploads', requireAuth, upload.single('file'), (req: AuthedRequest, res) => {
  if (!req.file || !req.file.buffer) {
    res.status(400).json({ error: 'Aucun fichier reçu.' });
    return;
  }
  const detected = detectImageExtension(req.file.buffer);
  if (!detected) {
    res.status(400).json({ error: 'Format non autorisé. Envoyez uniquement une image JPG, PNG, GIF ou WebP.' });
    return;
  }
  const filename = `img_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}.${detected.ext}`;
  const target = path.resolve(UPLOADS_DIR, filename);
  if (!target.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Nom de fichier invalide.' });
    return;
  }
  fs.writeFileSync(target, req.file.buffer);
  res.status(201).json({ url: `/api/uploads/${filename}`, mime: detected.mime });
});

app.get('/api/uploads/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|gif)$/.test(filename)) {
    res.status(400).json({ error: 'Fichier invalide.' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Image introuvable.' });
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolved);
});

// Tenant forgot-password request (public, zero account enumeration)
app.post('/api/auth/tenant/forgot-password', (req, res) => {
  const db = getDb();
  const lotNumber = Math.floor(Number(req.body?.lotNumber));
  const contact = String(req.body?.contact || '').trim().slice(0, 120);
  const note = String(req.body?.note || '').trim().slice(0, 300);

  if (!Number.isFinite(lotNumber) || lotNumber < 1 || lotNumber > 40) {
    res.status(400).json({ error: 'Numéro de lot invalide (1 à 40).' });
    return;
  }
  if (contact.length < 3) {
    res.status(400).json({ error: 'Veuillez indiquer votre nom ou numéro de téléphone.' });
    return;
  }

  const unitId = unitIdFromLot(lotNumber);
  const existing = db.passwordResetRequests.find((r) => r.unitId === unitId);
  if (!existing) {
    db.passwordResetRequests.unshift({
      unitId,
      lotNumber,
      contact,
      note,
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
    addAudit(
      db,
      'tenant',
      'forgot_password_request',
      'unit',
      unitId,
      `Demande de mot de passe oublié pour Lot #${lotNumber}.`
    );
    saveDb(db);
    broadcastAll({ type: 'condo:updated' });
  }
  res.json({ ok: true });
});

// ========================
// CONDO STATE ROUTE (RBAC FILTERED)
// ========================
app.get('/api/condo/state', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const isAdmin = req.session!.role === 'admin';
  const myUnitId = req.session!.id;

  const activeCampaign =
    db.campaigns.find((c) => c.status === 'active') || db.campaigns[0] || null;
  const totalCollected = db.payments
    .filter((p) => p.status === 'validated')
    .reduce((s, p) => s + p.amount, 0);
  const completedExpenses = db.expenses.filter((e) => e.kind === 'completed');
  const plannedExpenses = db.expenses.filter((e) => e.kind === 'planned');
  const totalSpent = completedExpenses.reduce((s, e) => s + e.amount, 0);
  const totalPlanned = plannedExpenses.reduce((s, e) => s + e.amount, 0);

  const activeStatuses = activeCampaign
    ? db.unitStatuses.filter((s) => s.campaignId === activeCampaign.campaignId)
    : [];
  const paidCount = activeStatuses.filter((s) => s.status === 'paid').length;

  const myInbox = db.inboxMessages.filter(
    (m) => m.senderId === myUnitId || m.recipientId === myUnitId
  );
  const unreadInboxCount = myInbox.filter((m) => m.recipientId === myUnitId && !m.read).length;

  // Auto-purge posts older than 30 days (along with reactions & comments)
  purgeExpiredAnnouncements(db);

  if (isAdmin) {
    res.json({
      role: 'admin',
      adminUsername: isEnvAdminConfigured() ? process.env.ADMIN_USERNAME : db.adminCredentials?.username || '',
      envOverrideActive: isEnvAdminConfigured(),
      settings: db.settings,
      units: db.units.map((u) => sanitizeUnitForTenant(u, true, true)),
      campaigns: db.campaigns,
      unitStatuses: db.unitStatuses,
      payments: db.payments,
      expenses: db.expenses,
      announcements: db.announcements,
      auditLogs: db.auditLogs,
      passwordResetRequests: db.passwordResetRequests,
      summary: {
        totalCollected,
        totalSpent,
        totalPlanned,
        netBalance: totalCollected - totalSpent,
        paidCount,
      },
      unreadInboxCount,
    });
  } else {
    res.json({
      role: 'tenant',
      settings: db.settings,
      myUnit: db.units.filter((u) => u.unitId === myUnitId).map((u) => sanitizeUnitForTenant(u, true))[0] || null,
      neighborsDirectory: db.units.map((u) => ({
        unitId: u.unitId,
        lotNumber: u.lotNumber,
        label: `Lot #${u.lotNumber} (${u.building})`,
      })),
      campaigns: db.campaigns.filter((c) => c.status !== 'draft'),
      myStatuses: db.unitStatuses.filter((s) => s.unitId === myUnitId),
      myPayments: db.payments.filter((p) => p.unitId === myUnitId),
      expenses: db.expenses, // completed + planned are transparent to all tenants!
      announcements: db.announcements.filter((a) => !a.hidden),
      summary: {
        totalCollected,
        totalSpent,
        totalPlanned,
        netBalance: totalCollected - totalSpent,
        paidCount,
      },
      unreadInboxCount,
    });
  }
});

// ========================
// ADMIN MUTATIONS
// ========================
app.patch('/api/condo/settings', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const body = req.body || {};
  db.settings = {
    ...db.settings,
    name: String(body.name ?? db.settings.name).trim().slice(0, 120) || db.settings.name,
    address: String(body.address ?? db.settings.address).trim().slice(0, 240),
    currency: (['DA', 'EUR', 'MAD', 'TND', 'USD'].includes(body.currency)
      ? body.currency
      : db.settings.currency) as typeof db.settings.currency,
    syndicName: String(body.syndicName ?? db.settings.syndicName).trim().slice(0, 120),
    bankName: String(body.bankName ?? db.settings.bankName).trim().slice(0, 120),
    iban: String(body.iban ?? db.settings.iban).trim().slice(0, 80),
    defaultAmount: Math.max(0, Number(body.defaultAmount ?? db.settings.defaultAmount) || 0),
    heroImageUrl:
      body.heroImageUrl !== undefined
        ? safeExternalUrl(body.heroImageUrl)
        : safeExternalUrl(db.settings.heroImageUrl || ''),
    updatedAt: new Date().toISOString(),
  };
  addAudit(db, 'admin', 'update_settings', 'settings', 'condo', `Paramètres mis à jour (${db.settings.name}).`);
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.json(db.settings);
});

app.patch('/api/condo/units/:lotNumber', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const lotNumber = Math.floor(Number(req.params.lotNumber));
  const unit = db.units.find((u) => u.lotNumber === lotNumber);
  if (!unit) {
    res.status(404).json({ error: 'Lot introuvable.' });
    return;
  }
  const b = req.body || {};
  unit.ownerName = String(b.ownerName ?? unit.ownerName).trim().slice(0, 120) || unit.ownerName;
  unit.email = String(b.email ?? unit.email).trim().slice(0, 180);
  unit.phone = String(b.phone ?? unit.phone).trim().slice(0, 40);
  unit.building = String(b.building ?? unit.building).trim().slice(0, 40);
  unit.floor = String(b.floor ?? unit.floor).trim().slice(0, 40);
  unit.surfaceM2 = Math.max(0, Number(b.surfaceM2 ?? unit.surfaceM2) || 0);
  unit.updatedAt = new Date().toISOString();
  addAudit(db, 'admin', 'update_unit', 'unit', unit.unitId, `Mise à jour fiche Lot #${lotNumber} (${unit.ownerName}).`);
  saveDb(db);
  res.json(sanitizeUnitForTenant(unit, true, true));
});

app.post('/api/condo/units/:lotNumber/access-key', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const lotNumber = Math.floor(Number(req.params.lotNumber));
  const unit = db.units.find((u) => u.lotNumber === lotNumber);
  if (!unit) {
    res.status(404).json({ error: 'Lot introuvable.' });
    return;
  }
  const now = new Date().toISOString();
  const generated = generateAccessKey(lotNumber);
  unit.accessKeyHash = generated.keyHash;
  unit.accessKeyHint = generated.keyHint;
  unit.accessKeyStatus = 'active';
  unit.accessKeyCreatedAt = now;
  unit.accessKeyUsedAt = '';
  unit.updatedAt = now;
  addAudit(db, 'admin', 'generate_access_key', 'unit', unit.unitId, `Clé d’accès générée pour Lot #${lotNumber} (${generated.keyHint}).`);
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.json({
    unitId: unit.unitId,
    lotNumber: unit.lotNumber,
    ownerName: unit.ownerName,
    accessKey: generated.plainKey,
    keyHint: generated.keyHint,
    status: 'active',
    createdAt: now,
  });
});

app.delete('/api/condo/units/:lotNumber/access-key', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const lotNumber = Math.floor(Number(req.params.lotNumber));
  const unit = db.units.find((u) => u.lotNumber === lotNumber);
  if (!unit) {
    res.status(404).json({ error: 'Lot introuvable.' });
    return;
  }
  unit.accessKeyHash = null;
  unit.accessKeyStatus = 'revoked';
  unit.updatedAt = new Date().toISOString();
  addAudit(db, 'admin', 'revoke_access_key', 'unit', unit.unitId, `Clé d’accès révoquée pour Lot #${lotNumber}.`);
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.json({ ok: true });
});

app.post('/api/condo/access-keys/generate-batch', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const forceAll = Boolean(req.body?.forceAll);
  const now = new Date().toISOString();
  const generatedList = [];
  for (const unit of db.units) {
    if (!forceAll && (unit.tenantPasswordHash || unit.accessKeyStatus === 'active')) {
      continue;
    }
    const generated = generateAccessKey(unit.lotNumber);
    unit.accessKeyHash = generated.keyHash;
    unit.accessKeyHint = generated.keyHint;
    unit.accessKeyStatus = 'active';
    unit.accessKeyCreatedAt = now;
    unit.accessKeyUsedAt = '';
    unit.updatedAt = now;
    generatedList.push({
      unitId: unit.unitId,
      lotNumber: unit.lotNumber,
      ownerName: unit.ownerName,
      accessKey: generated.plainKey,
      keyHint: generated.keyHint,
      status: 'active',
      createdAt: now,
    });
  }
  addAudit(
    db,
    'admin',
    'generate_access_keys_batch',
    'unit',
    'batch',
    `Génération groupée de ${generatedList.length} clé(s) d’accès locataire.`
  );
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.json({ keys: generatedList });
});

app.post('/api/condo/units/:lotNumber/reset-password', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const lotNumber = Math.floor(Number(req.params.lotNumber));
  const unit = db.units.find((u) => u.lotNumber === lotNumber);
  if (!unit) {
    res.status(404).json({ error: 'Lot introuvable.' });
    return;
  }
  const autoGenerate = Boolean(req.body?.autoGenerate);
  const passwordLength = Number(req.body?.passwordLength) || 10;
  const includeSymbols = Boolean(req.body?.includeSymbols);
  const rawNewPassword = String(req.body?.newPassword || '');
  const now = new Date().toISOString();

  if (autoGenerate) {
    const generated = generateTenantPassword(passwordLength, includeSymbols);
    unit.tenantPasswordHash = hashPassword(generated);
    unit.accessKeyHash = null;
    unit.accessKeyStatus = 'used';
    unit.accessKeyUsedAt = now;
    unit.updatedAt = now;
    db.passwordResetRequests = db.passwordResetRequests.filter((r) => r.unitId !== unit.unitId);
    addAudit(
      db,
      'admin',
      'set_tenant_password',
      'unit',
      unit.unitId,
      `Mot de passe locataire créé (génération auto) pour Lot #${lotNumber}.`
    );
    saveDb(db);
    broadcastAll({ type: 'condo:updated' });
    res.json({
      ok: true,
      hasPassword: true,
      unitId: unit.unitId,
      lotNumber: unit.lotNumber,
      ownerName: unit.ownerName,
      password: generated,
      createdAt: now,
    });
    return;
  }

  if (rawNewPassword && rawNewPassword.length < 6) {
    res.status(400).json({ error: 'Le mot de passe doit contenir au moins 6 caractères.' });
    return;
  }
  unit.tenantPasswordHash = rawNewPassword ? hashPassword(rawNewPassword) : null;
  if (rawNewPassword) {
    unit.accessKeyHash = null;
    unit.accessKeyStatus = 'used';
    unit.accessKeyUsedAt = now;
    db.passwordResetRequests = db.passwordResetRequests.filter((r) => r.unitId !== unit.unitId);
  }
  unit.updatedAt = now;
  addAudit(
    db,
    'admin',
    'reset_tenant_password',
    'unit',
    unit.unitId,
    rawNewPassword
      ? `Mot de passe locataire créé/modifié par l’administration pour Lot #${lotNumber}.`
      : `Mot de passe locataire réinitialisé pour Lot #${lotNumber}.`
  );
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.json({
    ok: true,
    hasPassword: Boolean(rawNewPassword),
    unitId: unit.unitId,
    lotNumber: unit.lotNumber,
    ownerName: unit.ownerName,
  });
});

app.delete('/api/condo/password-resets/:lotNumber', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const lotNumber = Math.floor(Number(req.params.lotNumber));
  if (!Number.isFinite(lotNumber) || lotNumber < 1 || lotNumber > 40) {
    res.status(400).json({ error: 'Numéro de lot invalide.' });
    return;
  }
  const unitId = unitIdFromLot(lotNumber);
  const before = db.passwordResetRequests.length;
  db.passwordResetRequests = db.passwordResetRequests.filter((r) => r.unitId !== unitId);
  if (db.passwordResetRequests.length !== before) {
    addAudit(
      db,
      'admin',
      'dismiss_password_reset',
      'unit',
      unitId,
      `Demande de mot de passe oublié traitée/ignorée pour Lot #${lotNumber}.`
    );
    saveDb(db);
    broadcastAll({ type: 'condo:updated' });
  }
  res.json({ ok: true });
});

app.post('/api/condo/passwords/generate-batch', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const forceAll = Boolean(req.body?.forceAll);
  const passwordLength = Number(req.body?.passwordLength) || 10;
  const includeSymbols = Boolean(req.body?.includeSymbols);
  const now = new Date().toISOString();
  const passwords: Array<{
    unitId: string;
    lotNumber: number;
    ownerName: string;
    password: string;
    createdAt: string;
  }> = [];

  for (const unit of db.units) {
    if (!forceAll && unit.tenantPasswordHash) {
      continue;
    }
    const generated = generateTenantPassword(passwordLength, includeSymbols);
    unit.tenantPasswordHash = hashPassword(generated);
    unit.accessKeyHash = null;
    unit.accessKeyStatus = 'used';
    unit.accessKeyUsedAt = now;
    unit.updatedAt = now;
    passwords.push({
      unitId: unit.unitId,
      lotNumber: unit.lotNumber,
      ownerName: unit.ownerName,
      password: generated,
      createdAt: now,
    });
  }

  addAudit(
    db,
    'admin',
    'generate_tenant_passwords_batch',
    'unit',
    'batch',
    `Création groupée de ${passwords.length} mot(s) de passe locataire.`
  );
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.json({ passwords, skipped: [] });
});

app.post('/api/condo/campaigns', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const title = String(req.body?.title || '').trim().slice(0, 160);
  const description = String(req.body?.description || '').trim().slice(0, 1000);
  const amountPerUnit = Math.max(1, Number(req.body?.amountPerUnit || 0));
  const dueDate = String(req.body?.dueDate || todayIso());
  const makeActive = Boolean(req.body?.makeActive);
  if (!title) {
    res.status(400).json({ error: 'Titre requis.' });
    return;
  }
  if (makeActive) {
    for (const c of db.campaigns) if (c.status === 'active') c.status = 'closed';
  }
  const campaignId = createId('camp');
  const camp = {
    campaignId,
    title,
    description,
    amountPerUnit,
    dueDate,
    status: (makeActive ? 'active' : 'draft') as 'active' | 'draft',
    createdAt: new Date().toISOString(),
  };
  db.campaigns.unshift(camp);
  const initSt = dueDate < todayIso() ? 'overdue' : 'pending';
  for (let i = 1; i <= 40; i++) {
    const unitId = unitIdFromLot(i);
    db.unitStatuses.push({
      statusId: `${campaignId}_${unitId}`,
      campaignId,
      unitId,
      lotNumber: i,
      amountDue: amountPerUnit,
      amountPaid: 0,
      status: initSt,
      lastPaymentDate: '',
      reminderCount: 0,
      lastReminderAt: '',
    });
  }
  addAudit(db, 'admin', 'create_campaign', 'campaign', campaignId, `Nouvel appel de fonds : ${title}`, amountPerUnit * 40);
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.status(201).json(camp);
});

app.patch('/api/condo/campaigns/:campaignId', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const camp = db.campaigns.find((c) => c.campaignId === req.params.campaignId);
  if (!camp) {
    res.status(404).json({ error: 'Appel de fonds introuvable.' });
    return;
  }

  const nextTitle =
    req.body?.title !== undefined ? String(req.body.title).trim().slice(0, 160) : camp.title;
  const nextDesc =
    req.body?.description !== undefined
      ? String(req.body.description).trim().slice(0, 1000)
      : camp.description;
  const nextAmount =
    req.body?.amountPerUnit !== undefined
      ? Math.max(1, Number(req.body.amountPerUnit) || camp.amountPerUnit)
      : camp.amountPerUnit;
  const nextDueDate =
    req.body?.dueDate !== undefined ? String(req.body.dueDate || camp.dueDate) : camp.dueDate;
  const rawStatus = req.body?.status;
  const nextStatus =
    rawStatus === 'active' || rawStatus === 'closed' || rawStatus === 'draft'
      ? (rawStatus as 'active' | 'closed' | 'draft')
      : camp.status;

  if (nextTitle.length < 2) {
    res.status(400).json({ error: 'Titre requis (min. 2 caractères).' });
    return;
  }

  if (nextStatus === 'active') {
    for (const c of db.campaigns) {
      if (c.campaignId !== camp.campaignId && c.status === 'active') c.status = 'closed';
    }
  }

  const amountChanged = nextAmount !== camp.amountPerUnit;
  const dueDateChanged = nextDueDate !== camp.dueDate;

  camp.title = nextTitle;
  camp.description = nextDesc;
  camp.amountPerUnit = nextAmount;
  camp.dueDate = nextDueDate;
  camp.status = nextStatus;

  if (amountChanged || dueDateChanged) {
    for (const st of db.unitStatuses) {
      if (st.campaignId === camp.campaignId) {
        if (amountChanged) st.amountDue = nextAmount;
        st.status = computeUnitStatus(st.amountPaid, st.amountDue, nextDueDate);
      }
    }
  }

  addAudit(
    db,
    'admin',
    'update_campaign',
    'campaign',
    camp.campaignId,
    `Modification appel de fonds : ${camp.title}`,
    camp.amountPerUnit * 40
  );
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.json(camp);
});

app.delete('/api/condo/campaigns/:campaignId', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const idx = db.campaigns.findIndex((c) => c.campaignId === req.params.campaignId);
  if (idx === -1) {
    res.status(404).json({ error: 'Appel de fonds introuvable.' });
    return;
  }
  const camp = db.campaigns[idx];
  const hasPayments = db.payments.some((p) => p.campaignId === camp.campaignId);
  if (hasPayments) {
    res.status(409).json({
      error:
        'Impossible de supprimer un appel de fonds contenant déjà des paiements. Vous pouvez le clôturer.',
    });
    return;
  }
  db.campaigns.splice(idx, 1);
  db.unitStatuses = db.unitStatuses.filter((st) => st.campaignId !== camp.campaignId);
  addAudit(
    db,
    'admin',
    'delete_campaign',
    'campaign',
    camp.campaignId,
    `Suppression appel de fonds : ${camp.title}`
  );
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.json({ ok: true });
});

app.post('/api/condo/payments', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const isAdmin = req.session!.role === 'admin';
  const lotNumber = isAdmin ? Math.floor(Number(req.body?.lotNumber)) : req.session!.lotNumber;
  const campaignId = String(req.body?.campaignId || '');
  const amount = Math.max(0.01, Number(req.body?.amount || 0));
  const paymentDate = String(req.body?.paymentDate || todayIso());
  const method = (['cash', 'transfer', 'check'].includes(req.body?.method)
    ? req.body.method
    : 'cash') as 'cash' | 'transfer' | 'check';
  const reference = String(req.body?.reference || '').trim().slice(0, 100);
  const proofUrl = safeExternalUrl(req.body?.proofUrl);
  const notes = String(req.body?.notes || '').trim().slice(0, 600);

  const unit = db.units.find((u) => u.lotNumber === lotNumber);
  const camp = db.campaigns.find((c) => c.campaignId === campaignId) || db.campaigns.find((c) => c.status === 'active');
  if (!unit || !camp) {
    res.status(400).json({ error: 'Lot ou appel de fonds introuvable.' });
    return;
  }

  const receiptNumber = isAdmin
    ? `REC-${new Date().getFullYear()}-${String(Math.floor(10000 + Math.random() * 89999))}`
    : '';
  const paymentId = createId('pay');
  const payment = {
    paymentId,
    campaignId: camp.campaignId,
    unitId: unit.unitId,
    lotNumber,
    payerName: unit.ownerName,
    amount,
    paymentDate,
    method,
    reference,
    proofUrl,
    status: (isAdmin ? 'validated' : 'pending_validation') as 'validated' | 'pending_validation',
    receiptNumber,
    notes,
    createdAt: new Date().toISOString(),
  };
  db.payments.unshift(payment);

  if (isAdmin) {
    const st = db.unitStatuses.find((s) => s.campaignId === camp.campaignId && s.unitId === unit.unitId);
    if (st) {
      st.amountPaid += amount;
      st.lastPaymentDate = paymentDate;
      st.status = computeUnitStatus(st.amountPaid, st.amountDue, camp.dueDate);
    }
    addAudit(db, 'admin', 'record_payment', 'payment', paymentId, `Dépôt validé Lot #${lotNumber} · ${receiptNumber}`, amount);
  }
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.status(201).json(payment);
});

app.post('/api/condo/payments/:paymentId/review', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const payment = db.payments.find((p) => p.paymentId === req.params.paymentId);
  if (!payment) {
    res.status(404).json({ error: 'Paiement introuvable.' });
    return;
  }
  const approve = Boolean(req.body?.approve);
  if (approve && payment.status !== 'validated') {
    payment.status = 'validated';
    payment.receiptNumber =
      payment.receiptNumber ||
      `REC-${new Date().getFullYear()}-${String(Math.floor(10000 + Math.random() * 89999))}`;
    const camp = db.campaigns.find((c) => c.campaignId === payment.campaignId);
    const st = db.unitStatuses.find((s) => s.campaignId === payment.campaignId && s.unitId === payment.unitId);
    if (st && camp) {
      st.amountPaid += payment.amount;
      st.lastPaymentDate = payment.paymentDate;
      st.status = computeUnitStatus(st.amountPaid, st.amountDue, camp.dueDate);
    }
    addAudit(db, 'admin', 'validate_payment', 'payment', payment.paymentId, `Validation Lot #${payment.lotNumber} · ${payment.receiptNumber}`, payment.amount);
  } else if (!approve) {
    payment.status = 'rejected';
    addAudit(db, 'admin', 'reject_payment', 'payment', payment.paymentId, `Refus déclaration Lot #${payment.lotNumber}`, payment.amount);
  }
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.json(payment);
});

// ========================
// EXPENSES (COMPLETED WORKS + FUTURE PLANNED WORKS)
// ========================
app.post('/api/condo/expenses', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const b = req.body || {};
  const title = String(b.title || '').trim().slice(0, 180);
  const amount = Math.max(0.01, Number(b.amount || 0));
  if (!title || !Number.isFinite(amount)) {
    res.status(400).json({ error: 'Motif et montant valides requis.' });
    return;
  }
  const kind: ExpenseKind = b.kind === 'planned' ? 'planned' : 'completed';
  const plannedStatus: PlannedStatus =
    kind === 'completed'
      ? 'completed'
      : (['planned', 'approved', 'in_progress', 'completed'].includes(b.plannedStatus)
          ? b.plannedStatus
          : 'planned');
  const now = new Date().toISOString();
  const expense = {
    expenseId: createId('exp'),
    kind,
    plannedStatus,
    title,
    description: String(b.description || '').trim().slice(0, 1200),
    amount,
    expenseDate: String(b.expenseDate || todayIso()),
    category: (['ascenseur', 'eclairage', 'entretien', 'plomberie', 'securite', 'jardinage', 'administratif', 'autre'].includes(b.category)
      ? b.category
      : 'autre') as ExpenseCategory,
    vendor: String(b.vendor || '').trim().slice(0, 140),
    receiptRef: String(b.receiptRef || '').trim().slice(0, 100),
    receiptUrl: safeExternalUrl(b.receiptUrl),
    priority: (['low', 'medium', 'high'].includes(b.priority) ? b.priority : 'medium') as 'low' | 'medium' | 'high',
    createdAt: now,
    updatedAt: now,
  };
  db.expenses.unshift(expense);
  addAudit(
    db,
    'admin',
    kind === 'planned' ? 'create_planned_expense' : 'create_expense',
    'expense',
    expense.expenseId,
    `${kind === 'planned' ? 'Travaux prévus' : 'Dépense accomplie'} : ${title}`,
    amount
  );
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.status(201).json(expense);
});

app.patch('/api/condo/expenses/:expenseId', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const exp = db.expenses.find((e) => e.expenseId === req.params.expenseId);
  if (!exp) {
    res.status(404).json({ error: 'Dépense introuvable.' });
    return;
  }
  const b = req.body || {};
  if (b.title !== undefined) exp.title = String(b.title).trim().slice(0, 180) || exp.title;
  if (b.description !== undefined) exp.description = String(b.description).trim().slice(0, 1200);
  if (b.amount !== undefined) exp.amount = Math.max(0.01, Number(b.amount) || exp.amount);
  if (b.expenseDate !== undefined) exp.expenseDate = String(b.expenseDate);
  if (b.category !== undefined) exp.category = b.category as ExpenseCategory;
  if (b.vendor !== undefined) exp.vendor = String(b.vendor).trim().slice(0, 140);
  if (b.receiptRef !== undefined) exp.receiptRef = String(b.receiptRef).trim().slice(0, 100);
  if (b.receiptUrl !== undefined) exp.receiptUrl = safeExternalUrl(b.receiptUrl);
  if (b.priority !== undefined && ['low', 'medium', 'high'].includes(b.priority)) exp.priority = b.priority;
  if (b.kind === 'completed' || b.kind === 'planned') exp.kind = b.kind;
  if (b.plannedStatus && ['planned', 'approved', 'in_progress', 'completed'].includes(b.plannedStatus)) {
    exp.plannedStatus = b.plannedStatus;
    if (b.plannedStatus === 'completed') exp.kind = 'completed';
  }
  exp.updatedAt = new Date().toISOString();
  addAudit(db, 'admin', 'update_expense', 'expense', exp.expenseId, `Mise à jour dépense : ${exp.title}`, exp.amount);
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.json(exp);
});

app.delete('/api/condo/expenses/:expenseId', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const idx = db.expenses.findIndex((e) => e.expenseId === req.params.expenseId);
  if (idx === -1) {
    res.status(404).json({ error: 'Introuvable.' });
    return;
  }
  const [removed] = db.expenses.splice(idx, 1);
  addAudit(db, 'admin', 'delete_expense', 'expense', removed.expenseId, `Suppression : ${removed.title}`, removed.amount);
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.json({ ok: true });
});

// ========================
// ANNOUNCEMENTS FOR RESIDENTS
// ========================
const POST_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function sanitizePostImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 240_000 && SAFE_DATA_IMAGE_RE.test(trimmed)) return trimmed;
  return safeExternalUrl(trimmed);
}

function purgeExpiredAnnouncements(db: ReturnType<typeof getDb>): boolean {
  const nowMs = Date.now();
  const expiredIds = new Set<string>();
  const kept = db.announcements.filter((a) => {
    const expMs = a.expiresAt
      ? new Date(a.expiresAt).getTime()
      : new Date(a.createdAt).getTime() + POST_TTL_MS;
    if (!Number.isNaN(expMs) && expMs <= nowMs) {
      expiredIds.add(a.announcementId);
      return false;
    }
    return true;
  });
  if (expiredIds.size === 0) return false;
  db.announcements = kept;
  db.reactions = (db.reactions || []).filter((r) => !expiredIds.has(r.announcementId));
  db.comments = (db.comments || []).filter((c) => !expiredIds.has(c.announcementId));
  saveDb(db);
  return true;
}

app.post('/api/condo/announcements', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  purgeExpiredAnnouncements(db);
  const session = req.session!;
  const isAdmin = session.role === 'admin';
  const b = req.body || {};
  const title = String(b.title || '').trim().slice(0, 180);
  const content = String(b.content || '').trim().slice(0, 2000);
  const imageUrl = sanitizePostImageUrl(b.imageUrl);
  const finalContent = content || (imageUrl ? 'Photo partagée' : '');
  const finalTitle = title || (finalContent ? finalContent.slice(0, 80) : '');
  if (!finalTitle || !finalContent) {
    res.status(400).json({ error: 'Texte ou photo requis.' });
    return;
  }
  const nowMs = Date.now();
  const now = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + POST_TTL_MS).toISOString();
  const actorId = isAdmin ? 'admin' : `lot_${String(session.lotNumber || 0).padStart(2, '0')}`;
  const authorName = isAdmin
    ? db.settings.syndicName || 'Administration'
    : String(session.name || `Voisin Lot #${session.lotNumber}`).slice(0, 120);
  const ann = {
    announcementId: createId('ann'),
    title: finalTitle,
    content: finalContent,
    category: (['travaux', 'reunion', 'securite', 'entretien', 'information'].includes(b.category)
      ? b.category
      : 'information') as AnnouncementCategory,
    pinned: isAdmin ? Boolean(b.pinned) : false,
    linkUrl: safeExternalUrl(b.linkUrl),
    imageUrl,
    authorName,
    authorId: actorId,
    authorRole: session.role,
    lotNumber: isAdmin ? 0 : Number(session.lotNumber || 0),
    hidden: false,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  };
  db.announcements.unshift(ann);
  addAudit(db, actorId, 'create_announcement', 'announcement', ann.announcementId, `Publication : ${finalTitle}`);
  saveDb(db);
  broadcastAll({ type: 'announcement:created', announcement: ann });
  res.status(201).json(ann);
});

app.patch('/api/condo/announcements/:id', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const ann = db.announcements.find((a) => a.announcementId === req.params.id);
  if (!ann) {
    res.status(404).json({ error: 'Annonce introuvable.' });
    return;
  }
  const b = req.body || {};
  const allowedCategories: AnnouncementCategory[] = ['travaux', 'reunion', 'securite', 'entretien', 'information'];
  if (b.title !== undefined) {
    const cleanTitle = String(b.title).trim().slice(0, 180);
    if (!cleanTitle) {
      res.status(400).json({ error: 'Le titre ne peut pas être vide.' });
      return;
    }
    ann.title = cleanTitle;
  }
  if (b.content !== undefined) {
    const cleanContent = String(b.content).trim().slice(0, 2000);
    if (!cleanContent) {
      res.status(400).json({ error: 'Le contenu ne peut pas être vide.' });
      return;
    }
    ann.content = cleanContent;
  }
  if (b.category !== undefined && allowedCategories.includes(b.category as AnnouncementCategory)) {
    ann.category = b.category as AnnouncementCategory;
  }
  if (b.pinned !== undefined) ann.pinned = Boolean(b.pinned);
  if (b.hidden !== undefined) ann.hidden = Boolean(b.hidden);
  if (b.linkUrl !== undefined) ann.linkUrl = safeExternalUrl(b.linkUrl);
  if (b.imageUrl !== undefined) ann.imageUrl = sanitizePostImageUrl(b.imageUrl);
  ann.updatedAt = new Date().toISOString();
  addAudit(
    db,
    'admin',
    b.hidden !== undefined ? (ann.hidden ? 'hide_announcement' : 'show_announcement') : 'update_announcement',
    'announcement',
    ann.announcementId,
    `${b.hidden !== undefined ? (ann.hidden ? 'Publication masquée' : 'Publication réaffichée') : 'Annonce modifiée'} : ${ann.title}`
  );
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  res.json(ann);
});

app.delete('/api/condo/announcements/:id', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const session = req.session!;
  const actorId = session.role === 'admin' ? 'admin' : `lot_${String(session.lotNumber || 0).padStart(2, '0')}`;
  const idx = db.announcements.findIndex((a) => a.announcementId === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Annonce introuvable.' });
    return;
  }
  const target = db.announcements[idx];
  if (session.role !== 'admin' && target.authorId !== actorId) {
    res.status(403).json({ error: 'Seule l’administration ou l’auteur peut supprimer cette publication.' });
    return;
  }
  const [removed] = db.announcements.splice(idx, 1);
  db.reactions = (db.reactions || []).filter((r) => r.announcementId !== removed.announcementId);
  db.comments = (db.comments || []).filter((c) => c.announcementId !== removed.announcementId);
  addAudit(db, actorId, 'delete_announcement', 'announcement', removed.announcementId, `Publication supprimée : ${removed.title}`);
  saveDb(db);
  broadcastAll({ type: 'condo:updated' });
  broadcastAll({ type: 'social:updated' });
  res.json({ ok: true });
});

// ========================
// FACEBOOK-STYLE REACTIONS & COMMENTS
// ========================
const ALLOWED_REACTIONS = new Set(['like', 'love', 'care', 'haha', 'wow', 'sad']);

app.get('/api/condo/social', requireAuth, (_req: AuthedRequest, res) => {
  const db = getDb();
  purgeExpiredAnnouncements(db);
  res.json({
    reactions: db.reactions || [],
    comments: (db.comments || []).slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  });
});

app.post('/api/condo/announcements/:id/reactions', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const session = req.session!;
  const announcementId = req.params.id;
  if (!db.announcements.some((a) => a.announcementId === announcementId)) {
    res.status(404).json({ error: 'Publication introuvable.' });
    return;
  }
  const rawType = req.body?.type;
  const actorId = session.role === 'admin' ? 'admin' : `lot_${String(session.lotNumber || 0).padStart(2, '0')}`;
  const reactionId = `${announcementId}__${actorId}`;
  db.reactions = db.reactions || [];
  const existingIdx = db.reactions.findIndex((r) => r.reactionId === reactionId);

  if (rawType === null || rawType === '') {
    if (existingIdx !== -1) db.reactions.splice(existingIdx, 1);
    saveDb(db);
    broadcastAll({ type: 'social:updated' });
    res.json({ reaction: null });
    return;
  }

  if (typeof rawType !== 'string' || !ALLOWED_REACTIONS.has(rawType)) {
    res.status(400).json({ error: 'Réaction invalide.' });
    return;
  }

  if (existingIdx !== -1 && db.reactions[existingIdx].type === rawType) {
    db.reactions.splice(existingIdx, 1);
    saveDb(db);
    broadcastAll({ type: 'social:updated' });
    res.json({ reaction: null });
    return;
  }

  const next = {
    reactionId,
    announcementId,
    actorId,
    actorName: String(session.name || (session.role === 'admin' ? 'Administration' : `Voisin Lot #${session.lotNumber}`)).slice(0, 120),
    lotNumber: Number(session.lotNumber || 0),
    type: rawType as 'like' | 'love' | 'care' | 'haha' | 'wow' | 'sad',
    updatedAt: new Date().toISOString(),
  };

  if (existingIdx !== -1) db.reactions[existingIdx] = next;
  else db.reactions.push(next);
  saveDb(db);
  broadcastAll({ type: 'social:updated' });
  res.json({ reaction: next });
});

app.post('/api/condo/announcements/:id/comments', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const session = req.session!;
  const announcementId = req.params.id;
  if (!db.announcements.some((a) => a.announcementId === announcementId)) {
    res.status(404).json({ error: 'Publication introuvable.' });
    return;
  }
  const text = String(req.body?.text || '').trim().slice(0, 1000);
  if (!text) {
    res.status(400).json({ error: 'Le commentaire ne peut pas être vide.' });
    return;
  }
  const authorId = session.role === 'admin' ? 'admin' : `lot_${String(session.lotNumber || 0).padStart(2, '0')}`;
  const comment = {
    commentId: createId('cmt'),
    announcementId,
    authorId,
    authorName: String(session.name || (session.role === 'admin' ? 'Administration' : `Voisin Lot #${session.lotNumber}`)).slice(0, 120),
    authorRole: session.role,
    lotNumber: Number(session.lotNumber || 0),
    text,
    createdAt: new Date().toISOString(),
  };
  db.comments = db.comments || [];
  db.comments.push(comment);
  saveDb(db);
  broadcastAll({ type: 'social:updated' });
  res.status(201).json(comment);
});

app.delete('/api/condo/comments/:commentId', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const session = req.session!;
  db.comments = db.comments || [];
  const idx = db.comments.findIndex((c) => c.commentId === req.params.commentId);
  if (idx === -1) {
    res.status(404).json({ error: 'Commentaire introuvable.' });
    return;
  }
  const actorId = session.role === 'admin' ? 'admin' : `lot_${String(session.lotNumber || 0).padStart(2, '0')}`;
  if (session.role !== 'admin' && db.comments[idx].authorId !== actorId) {
    res.status(403).json({ error: 'Non autorisé à supprimer ce commentaire.' });
    return;
  }
  db.comments.splice(idx, 1);
  saveDb(db);
  broadcastAll({ type: 'social:updated' });
  res.json({ ok: true });
});

app.post('/api/condo/reminders', requireAdmin, (req: AuthedRequest, res) => {
  const db = getDb();
  const title = String(req.body?.title || 'Rappel de cotisation').trim().slice(0, 160);
  const message = String(req.body?.message || '').trim().slice(0, 800);
  const lotNumbers: number[] = Array.isArray(req.body?.lotNumbers) ? req.body.lotNumbers : [];
  const activeCamp = db.campaigns.find((c) => c.status === 'active') || db.campaigns[0];
  if (!activeCamp || !message) {
    res.status(400).json({ error: 'Message requis.' });
    return;
  }
  const now = new Date().toISOString();
  const today = todayIso();
  let count = 0;

  for (const lot of lotNumbers) {
    const unitId = unitIdFromLot(lot);
    const st = db.unitStatuses.find((s) => s.campaignId === activeCamp.campaignId && s.unitId === unitId);
    if (st) {
      st.reminderCount += 1;
      st.lastReminderAt = today;
    }
    const msg = {
      messageId: createId('inb'),
      senderId: 'admin',
      senderName: db.settings.syndicName || 'Administration',
      senderRole: 'admin' as const,
      senderLot: 0,
      recipientId: unitId,
      text: `${title}\n${message}`,
      attachment: null,
      read: false,
      createdAt: now,
    };
    db.inboxMessages.push(msg);
    sendToUsers(['admin', unitId], { type: 'inbox:created', message: msg });
    count++;
  }
  addAudit(db, 'admin', 'send_reminders', 'notification', 'reminders', `Rappel envoyé dans la boîte de réception de ${count} voisin(s).`);
  saveDb(db);
  res.json({ ok: true, count });
});

// ========================
// REAL-TIME GROUP CHAT (VOISINS & ADMIN)
// ========================
app.get('/api/chat/messages', requireAuth, (_req, res) => {
  const db = getDb();
  res.json({
    messages: db.chatMessages.slice(-200),
    online: getPresenceList(),
  });
});

app.post('/api/chat/messages', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const text = String(req.body?.text || '').trim().slice(0, 1500);
  const rawAtt = req.body?.attachment as { type?: string; url?: string; label?: string } | undefined;
  let attachment: { type: 'image' | 'link'; url: string; label?: string } | null = null;
  if (rawAtt?.url) {
    const safe = safeExternalUrl(rawAtt.url);
    if (safe && (rawAtt.type === 'image' || rawAtt.type === 'link')) {
      attachment = {
        type: rawAtt.type,
        url: safe,
        label: rawAtt.label ? String(rawAtt.label).trim().slice(0, 120) : undefined,
      };
    }
  }
  if (!text && !attachment) {
    res.status(400).json({ error: 'Message ou pièce jointe requis.' });
    return;
  }

  const msg = {
    messageId: createId('chat'),
    senderId: req.session!.id,
    senderName: req.session!.name,
    senderRole: req.session!.role,
    lotNumber: req.session!.lotNumber,
    text,
    attachment,
    createdAt: new Date().toISOString(),
  };
  db.chatMessages.push(msg);
  if (db.chatMessages.length > 500) db.chatMessages = db.chatMessages.slice(-500);
  saveDb(db);
  broadcastAll({ type: 'chat:created', message: msg });
  res.status(201).json(msg);
});

app.delete('/api/chat/messages/:id', requireAdmin, (req, res) => {
  const db = getDb();
  const idx = db.chatMessages.findIndex((m) => m.messageId === req.params.id);
  if (idx !== -1) {
    db.chatMessages.splice(idx, 1);
    saveDb(db);
    broadcastAll({ type: 'chat:deleted', messageId: req.params.id });
  }
  res.json({ ok: true });
});

// ========================
// PRIVATE INBOX (BOÎTE DE RÉCEPTION PAR VOISIN)
// ========================
app.get('/api/inbox/messages', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const myId = req.session!.id;
  const messages = db.inboxMessages
    .filter((m) => m.senderId === myId || m.recipientId === myId)
    .slice(-300);

  const contacts =
    req.session!.role === 'admin'
      ? db.units.map((u) => ({
          id: u.unitId,
          label: `Lot #${u.lotNumber} — ${u.ownerName}`,
          lotNumber: u.lotNumber,
          role: 'tenant' as const,
        }))
      : [
          {
            id: 'admin',
            label: `${db.settings.syndicName || 'Administration'}`,
            lotNumber: 0,
            role: 'admin' as const,
          },
          ...db.units
            .filter((u) => u.unitId !== myId)
            .map((u) => ({
              id: u.unitId,
              label: `Lot #${u.lotNumber} (${u.building})`,
              lotNumber: u.lotNumber,
              role: 'tenant' as const,
            })),
        ];

  res.json({ messages, contacts });
});

app.post('/api/inbox/messages', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const recipientId = String(req.body?.recipientId || '').trim();
  const text = String(req.body?.text || '').trim().slice(0, 1500);
  const rawAtt = req.body?.attachment as { type?: string; url?: string; label?: string } | undefined;

  const validRecipient =
    recipientId === 'admin' || db.units.some((u) => u.unitId === recipientId);
  if (!validRecipient) {
    res.status(400).json({ error: 'Destinataire invalide.' });
    return;
  }
  if (recipientId === req.session!.id) {
    res.status(400).json({ error: 'Vous ne pouvez pas vous écrire à vous-même.' });
    return;
  }

  let attachment: { type: 'image' | 'link'; url: string; label?: string } | null = null;
  if (rawAtt?.url) {
    const safe = safeExternalUrl(rawAtt.url);
    if (safe && (rawAtt.type === 'image' || rawAtt.type === 'link')) {
      attachment = {
        type: rawAtt.type,
        url: safe,
        label: rawAtt.label ? String(rawAtt.label).trim().slice(0, 120) : undefined,
      };
    }
  }
  if (!text && !attachment) {
    res.status(400).json({ error: 'Message ou pièce jointe requis.' });
    return;
  }

  const msg = {
    messageId: createId('inb'),
    senderId: req.session!.id,
    senderName: req.session!.name,
    senderRole: req.session!.role,
    senderLot: req.session!.lotNumber,
    recipientId,
    text,
    attachment,
    read: false,
    createdAt: new Date().toISOString(),
  };
  db.inboxMessages.push(msg);
  if (db.inboxMessages.length > 1000) db.inboxMessages = db.inboxMessages.slice(-1000);
  saveDb(db);
  sendToUsers([req.session!.id, recipientId], { type: 'inbox:created', message: msg });
  res.status(201).json(msg);
});

app.post('/api/inbox/read', requireAuth, (req: AuthedRequest, res) => {
  const db = getDb();
  const partnerId = String(req.body?.partnerId || '');
  const myId = req.session!.id;
  let changed = false;
  for (const m of db.inboxMessages) {
    if (m.senderId === partnerId && m.recipientId === myId && !m.read) {
      m.read = true;
      changed = true;
    }
  }
  if (changed) saveDb(db);
  res.json({ ok: true });
});

// ========================
// VITE / STATIC SERVING
// ========================
async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          } else if (filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
            res.setHeader('Service-Worker-Allowed', '/');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Résidence Bâtiment 54 server listening on http://localhost:${PORT}`);
  });
}

void start();
