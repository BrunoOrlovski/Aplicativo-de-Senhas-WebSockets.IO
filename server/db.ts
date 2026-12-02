import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  DashboardAttendantStat,
  DashboardData,
  DashboardDeskStat,
  DashboardHourStat,
  DashboardSectorStat,
  Desk,
  ErpCustomer,
  QueueTicket,
  Sector,
  SectorColor,
  StoreSettings,
  SystemSnapshot,
  TicketPriority,
  TicketStatus,
  TodayStats,
  TvMediaItem,
} from '../src/shared/types.ts';
import { cleanCpf, normalizeFullName } from '../src/shared/cpf.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(__dirname, '..', 'data');
export const MEDIA_DIR = path.join(DATA_DIR, 'media');

if (!fs.existsSync(MEDIA_DIR)) {
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'loja-senhas.db');
const db = new DatabaseSync(DB_PATH);

function migrateSchema(): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sectors (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT 'blue',
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS desks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      default_sectors TEXT NOT NULL DEFAULT '[]',
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS erp_customers (
      cpf TEXT PRIMARY KEY,
      erp_id TEXT NOT NULL,
      full_name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_erp_customers_erp_id ON erp_customers(erp_id);

    CREATE TABLE IF NOT EXISTS tv_media (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'image',
      url TEXT NOT NULL,
      duration_seconds INTEGER NOT NULL DEFAULT 12,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cpf TEXT,
      erp_id TEXT,
      is_new_customer INTEGER NOT NULL DEFAULT 0,
      customer_name TEXT NOT NULL,
      sector_id TEXT NOT NULL,
      sector_name TEXT NOT NULL,
      sector_color TEXT NOT NULL DEFAULT 'blue',
      priority TEXT NOT NULL DEFAULT 'normal',
      status TEXT NOT NULL DEFAULT 'waiting',
      desk_id TEXT,
      desk_name TEXT,
      attendant_name TEXT,
      call_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      called_at TEXT,
      started_at TEXT,
      completed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
    CREATE INDEX IF NOT EXISTS idx_tickets_created_at ON tickets(created_at);
    CREATE INDEX IF NOT EXISTS idx_tickets_cpf ON tickets(cpf);
  `);
}

migrateSchema();

function seedDefaults(): void {
  const defaultSettings: Record<string, string> = {
    storeName: 'Central de Atendimento',
    strictCpfValidation: 'true',
    tvTickerMessage: '',
    erpApiUrl: process.env.ERP_API_URL || '',
    logoUrl: '',
  };

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
  );
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v);
  }

  // Configura os setores padrão caso o banco esteja iniciando vazio
  const hasPagamentos = db
    .prepare("SELECT 1 FROM sectors WHERE id = 'pagamentos'")
    .get();

  if (!hasPagamentos) {
    db.exec('DELETE FROM sectors;');
    const insertSector = db.prepare(
      'INSERT INTO sectors (id, name, description, color, active, sort_order) VALUES (?, ?, ?, ?, 1, ?)'
    );
    insertSector.run('pagamentos', 'Pagamentos', 'Faturas, boletos e negociação', 'emerald', 1);
    insertSector.run('contratacao', 'Contratação', 'Novos planos e contratos', 'emerald', 2);
    insertSector.run('alteracao-plano', 'Alteração de Plano', 'Upgrade e mudança de pacote', 'blue', 3);
    insertSector.run('suporte-tecnico', 'Suporte Técnico', 'Assistência e configuração', 'blue', 4);
    insertSector.run('troca-titularidade', 'Troca de Titularidade', 'Transferência de contrato', 'blue', 5);
    insertSector.run('mudanca-endereco', 'Mudança de Endereço', 'Transferência de instalação', 'blue', 6);
    insertSector.run('cancelamento', 'Cancelamento', 'Solicitações de encerramento', 'blue', 7);
  }

  // Garante Guichês 01 a 12 por padrão
  const hasGuiche01 = db
    .prepare("SELECT 1 FROM desks WHERE id = 'guiche-01'")
    .get();

  if (!hasGuiche01) {
    db.exec('DELETE FROM desks;');
  }

  const insertDesk = db.prepare(
    'INSERT OR IGNORE INTO desks (id, name, default_sectors, active, sort_order) VALUES (?, ?, ?, 1, ?)'
  );
  for (let i = 1; i <= 12; i++) {
    const num = String(i).padStart(2, '0');
    insertDesk.run(`guiche-${num}`, `Guichê ${num}`, '[]', i);
  }
}

seedDefaults();

function mapTicketRow(row: Record<string, unknown>): QueueTicket {
  return {
    id: Number(row.id),
    cpf: row.cpf ? String(row.cpf) : null,
    erpId: row.erp_id ? String(row.erp_id) : null,
    isNewCustomer: Number(row.is_new_customer || 0) === 1,
    customerName: String(row.customer_name),
    sectorId: String(row.sector_id),
    sectorName: String(row.sector_name),
    sectorColor: String(row.sector_color || 'blue') as SectorColor,
    priority: String(row.priority) as TicketPriority,
    status: String(row.status) as TicketStatus,
    deskId: row.desk_id ? String(row.desk_id) : null,
    deskName: row.desk_name ? String(row.desk_name) : null,
    attendantName: row.attendant_name ? String(row.attendant_name) : null,
    callCount: Number(row.call_count || 0),
    createdAt: String(row.created_at),
    calledAt: row.called_at ? String(row.called_at) : null,
    startedAt: row.started_at ? String(row.started_at) : null,
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

export function getSettings(): StoreSettings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    storeName: map.get('storeName') ?? 'Central de Atendimento',
    strictCpfValidation: map.get('strictCpfValidation') !== 'false',
    tvTickerMessage: map.get('tvTickerMessage') ?? '',
    erpApiUrl: map.get('erpApiUrl') ?? process.env.ERP_API_URL ?? '',
    logoUrl: map.get('logoUrl') ?? '',
  };
}

export function updateSettings(partial: Partial<StoreSettings>): StoreSettings {
  const upsert = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  if (partial.storeName !== undefined) {
    upsert.run('storeName', partial.storeName.trim() || 'Central de Atendimento');
  }
  if (partial.strictCpfValidation !== undefined) {
    upsert.run('strictCpfValidation', String(Boolean(partial.strictCpfValidation)));
  }
  if (partial.tvTickerMessage !== undefined) {
    upsert.run('tvTickerMessage', partial.tvTickerMessage.trim());
  }
  if (partial.erpApiUrl !== undefined) {
    upsert.run('erpApiUrl', partial.erpApiUrl.trim());
  }
  if (partial.logoUrl !== undefined) {
    upsert.run('logoUrl', partial.logoUrl.trim());
  }
  return getSettings();
}

export function getTvMedia(includeInactive = false): TvMediaItem[] {
  const query = includeInactive
    ? 'SELECT * FROM tv_media ORDER BY id DESC'
    : 'SELECT * FROM tv_media WHERE active = 1 ORDER BY id ASC';
  const rows = db.prepare(query).all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: Number(r.id),
    title: String(r.title),
    type: String(r.type) === 'video' ? 'video' : 'image',
    url: String(r.url),
    durationSeconds: Number(r.duration_seconds || 12),
    active: Number(r.active) === 1,
  }));
}

export function addTvMedia(params: {
  title: string;
  type: 'image' | 'video';
  url: string;
  durationSeconds?: number;
}): TvMediaItem {
  const now = new Date().toISOString();
  const res = db
    .prepare(
      'INSERT INTO tv_media (title, type, url, duration_seconds, active, created_at) VALUES (?, ?, ?, ?, 1, ?)'
    )
    .run(
      params.title.trim() || 'Banner da Loja',
      params.type,
      params.url.trim(),
      params.durationSeconds || 12,
      now
    );

  const row = db
    .prepare('SELECT * FROM tv_media WHERE id = ?')
    .get(Number(res.lastInsertRowid)) as Record<string, unknown>;
  return {
    id: Number(row.id),
    title: String(row.title),
    type: String(row.type) === 'video' ? 'video' : 'image',
    url: String(row.url),
    durationSeconds: Number(row.duration_seconds || 12),
    active: Number(row.active) === 1,
  };
}

export function deleteTvMedia(id: number): void {
  db.prepare('DELETE FROM tv_media WHERE id = ?').run(id);
}

export function getSectors(includeInactive = false): Sector[] {
  const query = includeInactive
    ? 'SELECT * FROM sectors ORDER BY sort_order ASC, name ASC'
    : 'SELECT * FROM sectors WHERE active = 1 ORDER BY sort_order ASC, name ASC';
  const rows = db.prepare(query).all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    description: String(r.description || ''),
    color: String(r.color || 'blue') as SectorColor,
    active: Number(r.active) === 1,
    sortOrder: Number(r.sort_order || 0),
  }));
}

export function saveSector(sector: {
  id?: string;
  name: string;
  description?: string;
  color?: SectorColor;
  active?: boolean;
}): Sector {
  const slug =
    sector.id?.trim() ||
    sector.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') ||
    `setor-${Date.now()}`;

  const existing = db.prepare('SELECT * FROM sectors WHERE id = ?').get(slug) as
    | Record<string, unknown>
    | undefined;

  if (existing) {
    db.prepare(
      'UPDATE sectors SET name = ?, description = ?, color = ?, active = ? WHERE id = ?'
    ).run(
      sector.name.trim(),
      (sector.description ?? String(existing.description)).trim(),
      sector.color ?? String(existing.color),
      sector.active === undefined ? Number(existing.active) : sector.active ? 1 : 0,
      slug
    );
  } else {
    const maxOrder = db
      .prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM sectors')
      .get() as { m: number };
    db.prepare(
      'INSERT INTO sectors (id, name, description, color, active, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      slug,
      sector.name.trim(),
      (sector.description ?? '').trim(),
      sector.color ?? 'blue',
      sector.active === false ? 0 : 1,
      maxOrder.m + 1
    );
  }

  const saved = db.prepare('SELECT * FROM sectors WHERE id = ?').get(slug) as Record<
    string,
    unknown
  >;
  return {
    id: String(saved.id),
    name: String(saved.name),
    description: String(saved.description || ''),
    color: String(saved.color || 'blue') as SectorColor,
    active: Number(saved.active) === 1,
    sortOrder: Number(saved.sort_order || 0),
  };
}

export function getDesks(includeInactive = false): Desk[] {
  const query = includeInactive
    ? 'SELECT * FROM desks ORDER BY sort_order ASC, name ASC'
    : 'SELECT * FROM desks WHERE active = 1 ORDER BY sort_order ASC, name ASC';
  const rows = db.prepare(query).all() as Array<Record<string, unknown>>;
  return rows.map((r) => {
    let defaultSectors: string[] = [];
    try {
      defaultSectors = JSON.parse(String(r.default_sectors || '[]'));
    } catch {
      defaultSectors = [];
    }
    return {
      id: String(r.id),
      name: String(r.name),
      defaultSectors,
      active: Number(r.active) === 1,
      sortOrder: Number(r.sort_order || 0),
    };
  });
}

export function saveDesk(desk: {
  id?: string;
  name: string;
  defaultSectors?: string[];
  active?: boolean;
}): Desk {
  const slug =
    desk.id?.trim() ||
    desk.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') ||
    `guiche-${Date.now()}`;

  const existing = db.prepare('SELECT * FROM desks WHERE id = ?').get(slug) as
    | Record<string, unknown>
    | undefined;

  if (existing) {
    db.prepare(
      'UPDATE desks SET name = ?, default_sectors = ?, active = ? WHERE id = ?'
    ).run(
      desk.name.trim(),
      JSON.stringify(desk.defaultSectors ?? JSON.parse(String(existing.default_sectors || '[]'))),
      desk.active === undefined ? Number(existing.active) : desk.active ? 1 : 0,
      slug
    );
  } else {
    const maxOrder = db
      .prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM desks')
      .get() as { m: number };
    db.prepare(
      'INSERT INTO desks (id, name, default_sectors, active, sort_order) VALUES (?, ?, ?, ?, ?)'
    ).run(
      slug,
      desk.name.trim(),
      JSON.stringify(desk.defaultSectors ?? []),
      desk.active === false ? 0 : 1,
      maxOrder.m + 1
    );
  }

  const saved = db.prepare('SELECT * FROM desks WHERE id = ?').get(slug) as Record<
    string,
    unknown
  >;
  return {
    id: String(saved.id),
    name: String(saved.name),
    defaultSectors: JSON.parse(String(saved.default_sectors || '[]')),
    active: Number(saved.active) === 1,
    sortOrder: Number(saved.sort_order || 0),
  };
}

export function findLocalErpCustomerByCpf(rawCpf: string): ErpCustomer | null {
  const cpf = cleanCpf(rawCpf);
  if (cpf.length !== 11) return null;
  const row = db
    .prepare('SELECT * FROM erp_customers WHERE cpf = ?')
    .get(cpf) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    cpf: String(row.cpf),
    erpId: String(row.erp_id),
    fullName: String(row.full_name),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function upsertErpCustomer(params: {
  cpf: string;
  erpId: string;
  fullName: string;
}): ErpCustomer {
  const cpf = cleanCpf(params.cpf);
  const erpId = params.erpId.trim();
  const fullName = normalizeFullName(params.fullName);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO erp_customers (cpf, erp_id, full_name, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(cpf) DO UPDATE SET
       erp_id = excluded.erp_id,
       full_name = excluded.full_name,
       updated_at = excluded.updated_at`
  ).run(cpf, erpId, fullName, now, now);

  db.prepare(
    `UPDATE tickets
     SET customer_name = ?, erp_id = ?, is_new_customer = 0
     WHERE cpf = ? AND status IN ('waiting', 'called', 'in_service')`
  ).run(fullName, erpId, cpf);

  return findLocalErpCustomerByCpf(cpf)!;
}

export function deleteErpCustomer(rawCpf: string): void {
  const cpf = cleanCpf(rawCpf);
  db.prepare('DELETE FROM erp_customers WHERE cpf = ?').run(cpf);
}

export function importErpCustomersBatch(
  records: Array<{ erpId: string; cpf: string; fullName: string }>
): number {
  let imported = 0;
  for (const item of records) {
    const cpf = cleanCpf(item.cpf);
    const erpId = String(item.erpId || '').trim();
    const fullName = normalizeFullName(item.fullName || '');
    if (cpf.length === 11 && erpId && fullName.length >= 2) {
      upsertErpCustomer({ cpf, erpId, fullName });
      imported += 1;
    }
  }
  return imported;
}

export function searchErpCustomers(search = '', limit = 60): ErpCustomer[] {
  const q = search.trim();
  let rows: Array<Record<string, unknown>>;
  if (!q) {
    rows = db
      .prepare('SELECT * FROM erp_customers ORDER BY updated_at DESC LIMIT ?')
      .all(limit) as Array<Record<string, unknown>>;
  } else {
    const digits = cleanCpf(q);
    rows = db
      .prepare(
        `SELECT * FROM erp_customers
         WHERE erp_id LIKE ? OR full_name LIKE ? OR (? != '' AND cpf LIKE ?)
         ORDER BY updated_at DESC LIMIT ?`
      )
      .all(`%${q}%`, `%${q}%`, digits, `%${digits}%`, limit) as Array<Record<string, unknown>>;
  }
  return rows.map((row) => ({
    cpf: String(row.cpf),
    erpId: String(row.erp_id),
    fullName: String(row.full_name),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }));
}

export function updateTicketCustomerName(ticketId: number, rawName: string): QueueTicket | null {
  const fullName = normalizeFullName(rawName);
  if (fullName.length < 2) return null;
  db.prepare('UPDATE tickets SET customer_name = ? WHERE id = ?').run(fullName, ticketId);
  return getTicketById(ticketId);
}

export function enqueueCustomer(params: {
  cpf?: string | null;
  erpId?: string | null;
  isNewCustomer?: boolean;
  fullName: string;
  sectorId: string;
  priority: TicketPriority;
}): { ticket: QueueTicket; position: number; alreadyWaiting: boolean } {
  const cpf = params.cpf ? cleanCpf(params.cpf) : '';
  const validCpfOrNull = cpf.length === 11 ? cpf : null;
  const erpId = params.erpId?.trim() || null;
  const isNewCustomer = Boolean(params.isNewCustomer || !erpId);
  const customerName = normalizeFullName(params.fullName);

  if (customerName.length < 2) {
    throw new Error('Informe o nome completo para ser chamado na TV.');
  }

  const sectorRow = db
    .prepare('SELECT * FROM sectors WHERE id = ?')
    .get(params.sectorId) as Record<string, unknown> | undefined;
  if (!sectorRow) {
    throw new Error('Setor inválido.');
  }

  if (validCpfOrNull) {
    const existingByCpf = db
      .prepare("SELECT * FROM tickets WHERE cpf = ? AND status = 'waiting' ORDER BY id DESC LIMIT 1")
      .get(validCpfOrNull) as Record<string, unknown> | undefined;

    if (existingByCpf) {
      db.prepare(
        `UPDATE tickets
         SET customer_name = ?, erp_id = ?, is_new_customer = ?, sector_id = ?, sector_name = ?, sector_color = ?, priority = ?
         WHERE id = ?`
      ).run(
        customerName,
        erpId,
        isNewCustomer ? 1 : 0,
        String(sectorRow.id),
        String(sectorRow.name),
        String(sectorRow.color || 'blue'),
        params.priority,
        Number(existingByCpf.id)
      );
      const updated = getTicketById(Number(existingByCpf.id))!;
      return {
        ticket: updated,
        position: getQueuePosition(updated.id),
        alreadyWaiting: true,
      };
    }
  } else {
    const twoMinAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const existingByName = db
      .prepare(
        "SELECT * FROM tickets WHERE cpf IS NULL AND customer_name = ? AND status = 'waiting' AND created_at >= ? ORDER BY id DESC LIMIT 1"
      )
      .get(customerName, twoMinAgo) as Record<string, unknown> | undefined;

    if (existingByName) {
      const updated = getTicketById(Number(existingByName.id))!;
      return {
        ticket: updated,
        position: getQueuePosition(updated.id),
        alreadyWaiting: true,
      };
    }
  }

  const now = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO tickets (
        cpf, erp_id, is_new_customer, customer_name, sector_id, sector_name, sector_color, priority, status, call_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'waiting', 0, ?)`
    )
    .run(
      validCpfOrNull,
      erpId,
      isNewCustomer ? 1 : 0,
      customerName,
      String(sectorRow.id),
      String(sectorRow.name),
      String(sectorRow.color || 'blue'),
      params.priority,
      now
    );

  const ticketId = Number(result.lastInsertRowid);
  const ticket = getTicketById(ticketId)!;
  const position = getQueuePosition(ticketId);
  return { ticket, position, alreadyWaiting: false };
}

export function getTicketById(id: number): QueueTicket | null {
  const row = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapTicketRow(row) : null;
}

export function getWaitingQueue(): QueueTicket[] {
  const rows = db
    .prepare(
      `SELECT * FROM tickets
       WHERE status = 'waiting'
       ORDER BY CASE WHEN priority = 'preferential' THEN 0 ELSE 1 END ASC, id ASC`
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map(mapTicketRow);
}

export function getQueuePosition(ticketId: number): number {
  const waiting = getWaitingQueue();
  const idx = waiting.findIndex((t) => t.id === ticketId);
  return idx === -1 ? 1 : idx + 1;
}

export function callNextTicket(params: {
  deskId: string;
  deskName: string;
  attendantName?: string;
  sectorIds?: string[];
  specificTicketId?: number;
}): QueueTicket | null {
  let targetRow: Record<string, unknown> | undefined;

  if (params.specificTicketId) {
    targetRow = db
      .prepare("SELECT * FROM tickets WHERE id = ? AND status = 'waiting'")
      .get(params.specificTicketId) as Record<string, unknown> | undefined;
  } else if (params.sectorIds && params.sectorIds.length > 0) {
    const placeholders = params.sectorIds.map(() => '?').join(', ');
    targetRow = db
      .prepare(
        `SELECT * FROM tickets
         WHERE status = 'waiting' AND sector_id IN (${placeholders})
         ORDER BY CASE WHEN priority = 'preferential' THEN 0 ELSE 1 END ASC, id ASC
         LIMIT 1`
      )
      .get(...params.sectorIds) as Record<string, unknown> | undefined;
  } else {
    targetRow = db
      .prepare(
        `SELECT * FROM tickets
         WHERE status = 'waiting'
         ORDER BY CASE WHEN priority = 'preferential' THEN 0 ELSE 1 END ASC, id ASC
         LIMIT 1`
      )
      .get() as Record<string, unknown> | undefined;
  }

  if (!targetRow) return null;

  const now = new Date().toISOString();
  db.prepare(
    "UPDATE tickets SET status = 'completed', completed_at = ? WHERE desk_id = ? AND status IN ('called', 'in_service')"
  ).run(now, params.deskId);

  db.prepare(
    `UPDATE tickets
     SET status = 'called',
         desk_id = ?,
         desk_name = ?,
         attendant_name = ?,
         call_count = call_count + 1,
         called_at = ?
     WHERE id = ?`
  ).run(
    params.deskId,
    params.deskName,
    params.attendantName?.trim() || null,
    now,
    Number(targetRow.id)
  );

  return getTicketById(Number(targetRow.id));
}

export function recallTicket(
  ticketId: number,
  deskId?: string,
  deskName?: string,
  attendantName?: string
): QueueTicket | null {
  const existing = getTicketById(ticketId);
  if (!existing || !['called', 'in_service'].includes(existing.status)) {
    return null;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE tickets
     SET call_count = call_count + 1,
         called_at = ?,
         desk_id = COALESCE(?, desk_id),
         desk_name = COALESCE(?, desk_name),
         attendant_name = COALESCE(?, attendant_name)
     WHERE id = ?`
  ).run(
    now,
    deskId || null,
    deskName || null,
    attendantName?.trim() || null,
    ticketId
  );

  return getTicketById(ticketId);
}

export function updateTicketStatus(
  ticketId: number,
  status: 'in_service' | 'completed' | 'no_show' | 'cancelled' | 'waiting'
): QueueTicket | null {
  const existing = getTicketById(ticketId);
  if (!existing) return null;

  const now = new Date().toISOString();
  if (status === 'in_service') {
    db.prepare("UPDATE tickets SET status = 'in_service', started_at = ? WHERE id = ?").run(
      now,
      ticketId
    );
  } else if (status === 'waiting') {
    db.prepare(
      "UPDATE tickets SET status = 'waiting', desk_id = NULL, desk_name = NULL, attendant_name = NULL WHERE id = ?"
    ).run(ticketId);
  } else {
    db.prepare('UPDATE tickets SET status = ?, completed_at = ? WHERE id = ?').run(
      status,
      now,
      ticketId
    );
  }

  return getTicketById(ticketId);
}

export function transferTicket(ticketId: number, targetSectorId: string): QueueTicket | null {
  const current = getTicketById(ticketId);
  if (!current) return null;

  const sectorRow = db
    .prepare('SELECT * FROM sectors WHERE id = ?')
    .get(targetSectorId) as Record<string, unknown> | undefined;
  if (!sectorRow) {
    throw new Error('Setor de destino inválido.');
  }

  const now = new Date().toISOString();
  db.prepare("UPDATE tickets SET status = 'completed', completed_at = ? WHERE id = ?").run(
    now,
    ticketId
  );

  const result = db
    .prepare(
      `INSERT INTO tickets (
        cpf, erp_id, is_new_customer, customer_name, sector_id, sector_name, sector_color, priority, status, call_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'waiting', 0, ?)`
    )
    .run(
      current.cpf,
      current.erpId,
      current.isNewCustomer ? 1 : 0,
      current.customerName,
      String(sectorRow.id),
      String(sectorRow.name),
      String(sectorRow.color || 'blue'),
      current.priority,
      now
    );

  return getTicketById(Number(result.lastInsertRowid));
}

export function clearWaitingQueue(): void {
  const now = new Date().toISOString();
  db.prepare(
    "UPDATE tickets SET status = 'cancelled', completed_at = ? WHERE status IN ('waiting', 'called', 'in_service')"
  ).run(now);
}

export function getTodayStats(): TodayStats {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startIso = startOfDay.toISOString();

  const counts = db
    .prepare(
      `SELECT
         SUM(CASE WHEN status = 'waiting' THEN 1 ELSE 0 END) as waiting_cnt,
         SUM(CASE WHEN status IN ('called', 'in_service') THEN 1 ELSE 0 END) as progress_cnt,
         SUM(CASE WHEN status = 'completed' AND created_at >= ? THEN 1 ELSE 0 END) as completed_cnt,
         SUM(CASE WHEN status = 'no_show' AND created_at >= ? THEN 1 ELSE 0 END) as noshow_cnt
       FROM tickets`
    )
    .get(startIso, startIso) as Record<string, unknown>;

  const waitRows = db
    .prepare(
      `SELECT created_at, called_at
       FROM tickets
       WHERE called_at IS NOT NULL AND created_at >= ?`
    )
    .all(startIso) as Array<{ created_at: string; called_at: string }>;

  let avgWaitSeconds = 0;
  if (waitRows.length > 0) {
    const totalMs = waitRows.reduce((acc, r) => {
      const diff = new Date(r.called_at).getTime() - new Date(r.created_at).getTime();
      return acc + Math.max(0, diff);
    }, 0);
    avgWaitSeconds = Math.round(totalMs / waitRows.length / 1000);
  }

  return {
    waitingCount: Number(counts.waiting_cnt || 0),
    inProgressCount: Number(counts.progress_cnt || 0),
    completedCount: Number(counts.completed_cnt || 0),
    noShowCount: Number(counts.noshow_cnt || 0),
    avgWaitSeconds,
  };
}

export function getSystemSnapshot(): SystemSnapshot {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startIso = startOfDay.toISOString();

  const waiting = getWaitingQueue();

  const activeRows = db
    .prepare(
      `SELECT * FROM tickets
       WHERE status IN ('called', 'in_service')
       ORDER BY called_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const recentRows = db
    .prepare(
      `SELECT * FROM tickets
       WHERE called_at IS NOT NULL AND called_at >= ?
       ORDER BY called_at DESC
       LIMIT 8`
    )
    .all(startIso) as Array<Record<string, unknown>>;

  return {
    waiting,
    activeCalls: activeRows.map(mapTicketRow),
    recentCalls: recentRows.map(mapTicketRow),
    sectors: getSectors(false),
    desks: getDesks(false),
    media: getTvMedia(false),
    settings: getSettings(),
    statsToday: getTodayStats(),
    serverTime: new Date().toISOString(),
  };
}

function formatLocalDateYmd(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getDashboardData(params: {
  startDate?: string;
  endDate?: string;
  sectorId?: string;
}): DashboardData {
  const todayYmd = formatLocalDateYmd(new Date());
  const startYmd =
    params.startDate && /^\d{4}-\d{2}-\d{2}$/.test(params.startDate)
      ? params.startDate
      : todayYmd;
  const endYmd =
    params.endDate && /^\d{4}-\d{2}-\d{2}$/.test(params.endDate)
      ? params.endDate
      : startYmd;

  const startLocal = new Date(`${startYmd}T00:00:00.000`);
  const endLocal = new Date(`${endYmd}T23:59:59.999`);
  const startIso = startLocal.toISOString();
  const endIso = endLocal.toISOString();

  const sectorFilter = params.sectorId?.trim() || '';

  const rows = (
    sectorFilter
      ? db
          .prepare(
            `SELECT * FROM tickets
             WHERE created_at >= ? AND created_at <= ? AND sector_id = ?
             ORDER BY id DESC`
          )
          .all(startIso, endIso, sectorFilter)
      : db
          .prepare(
            `SELECT * FROM tickets
             WHERE created_at >= ? AND created_at <= ?
             ORDER BY id DESC`
          )
          .all(startIso, endIso)
  ) as Array<Record<string, unknown>>;

  const tickets = rows.map(mapTicketRow);

  // Fila atual em tempo real
  const liveWaiting = getWaitingQueue().filter(
    (t) => !sectorFilter || t.sectorId === sectorFilter
  );
  const liveActiveRows = db
    .prepare("SELECT * FROM tickets WHERE status IN ('called', 'in_service')")
    .all() as Array<Record<string, unknown>>;
  const liveActive = liveActiveRows
    .map(mapTicketRow)
    .filter((t) => !sectorFilter || t.sectorId === sectorFilter);

  const nowMs = Date.now();
  let maxWaitNowSeconds = 0;
  for (const w of liveWaiting) {
    const waitSec = Math.max(0, Math.round((nowMs - new Date(w.createdAt).getTime()) / 1000));
    if (waitSec > maxWaitNowSeconds) maxWaitNowSeconds = waitSec;
  }

  let completedCount = 0;
  let noShowCount = 0;
  let cancelledCount = 0;
  let preferentialCount = 0;
  let normalCount = 0;
  let erpCustomerCount = 0;
  let newCustomerCount = 0;

  let waitSumSec = 0;
  let waitCnt = 0;
  let serviceSumSec = 0;
  let serviceCnt = 0;

  const sectorMap = new Map<
    string,
    {
      sectorId: string;
      sectorName: string;
      sectorColor: SectorColor;
      total: number;
      completed: number;
      waiting: number;
      noShow: number;
      waitSum: number;
      waitCnt: number;
      serviceSum: number;
      serviceCnt: number;
    }
  >();

  for (const s of getSectors(false)) {
    if (sectorFilter && s.id !== sectorFilter) continue;
    sectorMap.set(s.id, {
      sectorId: s.id,
      sectorName: s.name,
      sectorColor: s.color,
      total: 0,
      completed: 0,
      waiting: 0,
      noShow: 0,
      waitSum: 0,
      waitCnt: 0,
      serviceSum: 0,
      serviceCnt: 0,
    });
  }

  const deskMap = new Map<
    string,
    {
      deskName: string;
      completed: number;
      inProgress: number;
      noShow: number;
      serviceSum: number;
      serviceCnt: number;
    }
  >();

  const attendantMap = new Map<
    string,
    {
      attendantName: string;
      completed: number;
      serviceSum: number;
      serviceCnt: number;
    }
  >();

  const hourCounts = new Array<number>(24).fill(0);

  for (const t of tickets) {
    if (t.status === 'completed') completedCount++;
    else if (t.status === 'no_show') noShowCount++;
    else if (t.status === 'cancelled') cancelledCount++;

    if (t.priority === 'preferential') preferentialCount++;
    else normalCount++;

    if (t.erpId && !t.isNewCustomer) erpCustomerCount++;
    else newCustomerCount++;

    const createdMs = new Date(t.createdAt).getTime();
    const hour = new Date(t.createdAt).getHours();
    if (hour >= 0 && hour < 24) {
      hourCounts[hour]++;
    }

    let ticketWaitSec: number | null = null;
    if (t.calledAt) {
      ticketWaitSec = Math.max(0, Math.round((new Date(t.calledAt).getTime() - createdMs) / 1000));
      waitSumSec += ticketWaitSec;
      waitCnt++;
    }

    let ticketServiceSec: number | null = null;
    const serviceStartIso = t.startedAt || t.calledAt;
    if (t.status === 'completed' && t.completedAt && serviceStartIso) {
      ticketServiceSec = Math.max(
        0,
        Math.round(
          (new Date(t.completedAt).getTime() - new Date(serviceStartIso).getTime()) / 1000
        )
      );
      serviceSumSec += ticketServiceSec;
      serviceCnt++;
    }

    // Por Setor
    let secEntry = sectorMap.get(t.sectorId);
    if (!secEntry) {
      secEntry = {
        sectorId: t.sectorId,
        sectorName: t.sectorName,
        sectorColor: t.sectorColor,
        total: 0,
        completed: 0,
        waiting: 0,
        noShow: 0,
        waitSum: 0,
        waitCnt: 0,
        serviceSum: 0,
        serviceCnt: 0,
      };
      sectorMap.set(t.sectorId, secEntry);
    }
    secEntry.total++;
    if (t.status === 'completed') secEntry.completed++;
    if (t.status === 'waiting') secEntry.waiting++;
    if (t.status === 'no_show') secEntry.noShow++;
    if (ticketWaitSec !== null) {
      secEntry.waitSum += ticketWaitSec;
      secEntry.waitCnt++;
    }
    if (ticketServiceSec !== null) {
      secEntry.serviceSum += ticketServiceSec;
      secEntry.serviceCnt++;
    }

    // Por Guichê
    if (t.deskName) {
      let dEntry = deskMap.get(t.deskName);
      if (!dEntry) {
        dEntry = {
          deskName: t.deskName,
          completed: 0,
          inProgress: 0,
          noShow: 0,
          serviceSum: 0,
          serviceCnt: 0,
        };
        deskMap.set(t.deskName, dEntry);
      }
      if (t.status === 'completed') dEntry.completed++;
      if (t.status === 'called' || t.status === 'in_service') dEntry.inProgress++;
      if (t.status === 'no_show') dEntry.noShow++;
      if (ticketServiceSec !== null) {
        dEntry.serviceSum += ticketServiceSec;
        dEntry.serviceCnt++;
      }
    }

    // Por Atendente
    if (t.attendantName && t.status === 'completed') {
      const key = t.attendantName.trim();
      let aEntry = attendantMap.get(key);
      if (!aEntry) {
        aEntry = {
          attendantName: key,
          completed: 0,
          serviceSum: 0,
          serviceCnt: 0,
        };
        attendantMap.set(key, aEntry);
      }
      aEntry.completed++;
      if (ticketServiceSec !== null) {
        aEntry.serviceSum += ticketServiceSec;
        aEntry.serviceCnt++;
      }
    }
  }

  const bySector: DashboardSectorStat[] = Array.from(sectorMap.values())
    .map((s) => ({
      sectorId: s.sectorId,
      sectorName: s.sectorName,
      sectorColor: s.sectorColor,
      total: s.total,
      completed: s.completed,
      waiting: s.waiting,
      noShow: s.noShow,
      avgWaitSeconds: s.waitCnt > 0 ? Math.round(s.waitSum / s.waitCnt) : 0,
      avgServiceSeconds: s.serviceCnt > 0 ? Math.round(s.serviceSum / s.serviceCnt) : 0,
    }))
    .sort((a, b) => b.total - a.total || a.sectorName.localeCompare(b.sectorName));

  const byDesk: DashboardDeskStat[] = Array.from(deskMap.values())
    .map((d) => ({
      deskName: d.deskName,
      completed: d.completed,
      inProgress: d.inProgress,
      noShow: d.noShow,
      avgServiceSeconds: d.serviceCnt > 0 ? Math.round(d.serviceSum / d.serviceCnt) : 0,
    }))
    .sort((a, b) => b.completed - a.completed || a.deskName.localeCompare(b.deskName));

  const byAttendant: DashboardAttendantStat[] = Array.from(attendantMap.values())
    .map((a) => ({
      attendantName: a.attendantName,
      completed: a.completed,
      avgServiceSeconds: a.serviceCnt > 0 ? Math.round(a.serviceSum / a.serviceCnt) : 0,
    }))
    .sort((a, b) => b.completed - a.completed);

  // Faixa comercial padrão 08h às 19h expandida caso haja movimento antes/depois
  let minHour = 8;
  let maxHour = 19;
  for (let h = 0; h < 24; h++) {
    if (hourCounts[h] > 0) {
      if (h < minHour) minHour = h;
      if (h > maxHour) maxHour = h;
    }
  }

  const byHour: DashboardHourStat[] = [];
  for (let h = minHour; h <= maxHour; h++) {
    byHour.push({
      hour: h,
      label: `${String(h).padStart(2, '0')}h`,
      count: hourCounts[h],
    });
  }

  return {
    range: {
      startDate: startYmd,
      endDate: endYmd,
    },
    summary: {
      totalTickets: tickets.length,
      waitingNow: liveWaiting.length,
      inServiceNow: liveActive.length,
      completedCount,
      noShowCount,
      cancelledCount,
      preferentialCount,
      normalCount,
      erpCustomerCount,
      newCustomerCount,
      avgWaitSeconds: waitCnt > 0 ? Math.round(waitSumSec / waitCnt) : 0,
      maxWaitNowSeconds,
      avgServiceSeconds: serviceCnt > 0 ? Math.round(serviceSumSec / serviceCnt) : 0,
    },
    bySector,
    byDesk,
    byAttendant,
    byHour,
    tickets: tickets.slice(0, 500),
  };
}
