import express from 'express';
import { createServer } from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server as SocketIOServer } from 'socket.io';
import {
  addTvMedia,
  callNextTicket,
  clearWaitingQueue,
  deleteErpCustomer,
  deleteTvMedia,
  enqueueCustomer,
  getDashboardData,
  getDesks,
  getSectors,
  getSettings,
  getSystemSnapshot,
  getTicketById,
  getTvMedia,
  importErpCustomersBatch,
  MEDIA_DIR,
  recallTicket,
  saveDesk,
  saveSector,
  searchErpCustomers,
  transferTicket,
  updateSettings,
  updateTicketCustomerName,
  updateTicketStatus,
  upsertErpCustomer,
} from './db.ts';
import { lookupCustomerInErp } from './erp.ts';
import { synthesizeMaleSpeechMp3 } from './tts.ts';
import { cleanCpf, isValidCpf } from '../src/shared/cpf.ts';
import type {
  CallAnnouncement,
  CpfLookupResponse,
  SectorColor,
  TicketPriority,
} from '../src/shared/types.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 3000);

const app = express();

// Upload direto de imagens ou vídeos da TV (até 80 MB na rede local)
app.post(
  '/api/admin/media/upload',
  express.raw({ type: ['image/*', 'video/*', 'application/octet-stream'], limit: '80mb' }),
  (req, res) => {
    try {
      const rawName = String(req.query.filename || 'midia.jpg');
      const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const finalFile = `${Date.now()}-${safeName}`;
      const fullPath = path.join(MEDIA_DIR, finalFile);

      const buffer = req.body as Buffer;
      if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
        res.status(400).json({ error: 'Arquivo vazio.' });
        return;
      }

      fs.writeFileSync(fullPath, buffer);
      const contentType = String(req.headers['content-type'] || '');
      const isVideo =
        contentType.startsWith('video/') || /\.(mp4|webm|ogg|mov)$/i.test(safeName);

      const url = `/media/${finalFile}`;
      const isLogo = req.query.asLogo === '1';

      if (isLogo) {
        const settings = updateSettings({ logoUrl: url });
        broadcastSync();
        res.status(201).json({ url, settings });
        return;
      }

      const item = addTvMedia({
        title: String(req.query.title || rawName),
        type: isVideo ? 'video' : 'image',
        url,
        durationSeconds: Number(req.query.duration || 12),
      });

      broadcastSync();
      res.status(201).json({ item, media: getTvMedia(true) });
    } catch {
      res.status(500).json({ error: 'Falha ao salvar mídia no servidor.' });
    }
  }
);

app.use(express.json({ limit: '5mb' }));
app.use('/media', express.static(MEDIA_DIR));

const httpServer = createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: {
    origin: '*',
  },
  pingInterval: 10000,
  pingTimeout: 8000,
});

// Presença dos atendentes: socketId -> guichê/nome conectado
const deskSessions = new Map<string, { deskId: string; attendantName: string }>();
const lastAttendantByDesk = new Map<string, string>();

function buildPresence() {
  return getDesks()
    .filter((d) => d.active)
    .map((d) => {
      const sessions = [...deskSessions.values()].filter((s) => s.deskId === d.id);
      const online = sessions.length > 0;
      const name = online
        ? sessions[sessions.length - 1].attendantName
        : lastAttendantByDesk.get(d.id) || '';
      return { deskId: d.id, deskName: d.name, attendantName: name, online };
    });
}

function buildSnapshot() {
  return { ...getSystemSnapshot(), presence: buildPresence() };
}

function broadcastSync(): void {
  io.emit('state:sync', buildSnapshot());
}

function getLocalAddresses(): string[] {
  const nets = os.networkInterfaces();
  const addresses: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        addresses.push(net.address);
      }
    }
  }
  return addresses;
}

io.on('connection', (socket) => {
  socket.emit('state:sync', buildSnapshot());

  socket.on('desk:join', (payload: { deskId?: string; attendantName?: string }) => {
    const deskId = String(payload?.deskId || '');
    const attendantName = String(payload?.attendantName || '').trim().slice(0, 60);
    if (!deskId || !attendantName) return;
    deskSessions.set(socket.id, { deskId, attendantName });
    lastAttendantByDesk.set(deskId, attendantName);
    broadcastSync();
  });

  socket.on('desk:leave', () => {
    if (deskSessions.delete(socket.id)) broadcastSync();
  });

  socket.on('disconnect', () => {
    if (deskSessions.delete(socket.id)) broadcastSync();
  });
});

app.get('/api/network-info', (_req, res) => {
  res.json({
    port: PORT,
    addresses: getLocalAddresses(),
  });
});

app.get('/api/snapshot', (_req, res) => {
  res.json(buildSnapshot());
});

app.get('/api/dashboard', (req, res) => {
  const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
  const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
  const sectorId = typeof req.query.sectorId === 'string' ? req.query.sectorId : undefined;
  res.json(getDashboardData({ startDate, endDate, sectorId }));
});

app.get('/api/tts', async (req, res) => {
  try {
    const text = String(req.query.text || '').trim();
    if (!text) {
      res.status(400).json({ error: 'Texto não informado.' });
      return;
    }
    const mp3Buffer = await synthesizeMaleSpeechMp3(text);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(mp3Buffer);
  } catch (err) {
    console.warn('[TTS] Falha ao sintetizar áudio neural, cliente usará fallback local:', err);
    res.status(503).json({ error: 'Síntese neural indisponível no momento.' });
  }
});

async function handleCpfValidationAndLookup(
  rawCpf: string,
  res: express.Response
): Promise<void> {
  const cpf = cleanCpf(rawCpf);
  const settings = getSettings();

  if (cpf.length !== 11) {
    res.status(400).json({ valid: false, error: 'O CPF deve conter 11 dígitos.' });
    return;
  }

  if (settings.strictCpfValidation && !isValidCpf(cpf)) {
    res.status(400).json({ valid: false, error: 'CPF inválido. Confira os números digitados.' });
    return;
  }

  const lookup = await lookupCustomerInErp(cpf);
  const response: CpfLookupResponse = {
    valid: true,
    cpf,
    found: lookup.found,
    source: lookup.source,
    customer: lookup.customer,
  };

  res.json(response);
}

app.post('/api/customers/validate-cpf', async (req, res) => {
  await handleCpfValidationAndLookup(String(req.body?.cpf || ''), res);
});

app.get('/api/customers/by-cpf/:cpf', async (req, res) => {
  await handleCpfValidationAndLookup(req.params.cpf, res);
});

app.get('/api/customers', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  res.json({ customers: searchErpCustomers(q, 80) });
});

app.post('/api/customers', (req, res) => {
  const cpf = cleanCpf(String(req.body?.cpf || ''));
  const erpId = String(req.body?.erpId || '').trim();
  const fullName = String(req.body?.fullName || '').trim();

  if (cpf.length !== 11 || !erpId || fullName.length < 2) {
    res.status(400).json({ error: 'Informe ID no ERP, CPF (11 dígitos) e Nome Completo.' });
    return;
  }

  const customer = upsertErpCustomer({ cpf, erpId, fullName });
  broadcastSync();
  res.status(201).json({ customer });
});

app.put('/api/customers/:cpf', (req, res) => {
  const cpf = cleanCpf(req.params.cpf);
  const erpId = String(req.body?.erpId || '').trim();
  const fullName = String(req.body?.fullName || '').trim();

  if (cpf.length !== 11 || !erpId || fullName.length < 2) {
    res.status(400).json({ error: 'Dados inválidos para atualizar cliente ERP.' });
    return;
  }

  const customer = upsertErpCustomer({ cpf, erpId, fullName });
  broadcastSync();
  res.json({ customer });
});

app.delete('/api/customers/:cpf', (req, res) => {
  deleteErpCustomer(req.params.cpf);
  res.json({ ok: true });
});

app.post('/api/customers/import', (req, res) => {
  const rawText = String(req.body?.csvText || '');
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const records: Array<{ erpId: string; cpf: string; fullName: string }> = [];
  for (const line of lines) {
    const parts = line.split(/[;,\t]/).map((p) => p.trim());
    if (parts.length < 3) continue;
    if (/^id|erp|cod/i.test(parts[0]) && /cpf/i.test(parts[1])) continue;
    records.push({
      erpId: parts[0],
      cpf: parts[1],
      fullName: parts.slice(2).join(' '),
    });
  }

  const importedCount = importErpCustomersBatch(records);
  broadcastSync();
  res.json({ importedCount });
});

app.post('/api/tickets', async (req, res) => {
  try {
    const rawCpf = req.body?.cpf ? cleanCpf(String(req.body.cpf)) : '';
    const isNewCustomer = Boolean(req.body?.isNewCustomer);
    const sectorId = String(req.body?.sectorId || '');
    const priority: TicketPriority =
      req.body?.priority === 'preferential' ? 'preferential' : 'normal';

    const settings = getSettings();

    if (rawCpf) {
      if (rawCpf.length !== 11) {
        res.status(400).json({ error: 'O CPF deve conter 11 dígitos.' });
        return;
      }
      if (settings.strictCpfValidation && !isValidCpf(rawCpf)) {
        res.status(400).json({ error: 'CPF inválido. Confira os números digitados.' });
        return;
      }
    } else if (!isNewCustomer) {
      res.status(400).json({ error: 'Informe o CPF ou selecione Cliente Sem Cadastro.' });
      return;
    }

    let fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    let erpId: string | null =
      typeof req.body?.erpId === 'string' && req.body.erpId.trim()
        ? req.body.erpId.trim()
        : null;

    if (rawCpf && !isNewCustomer) {
      const lookup = await lookupCustomerInErp(rawCpf);
      if (lookup.found && lookup.customer) {
        erpId = lookup.customer.erpId;
        fullName = lookup.customer.fullName;
      }
    }

    if (!fullName || fullName.length < 2) {
      res.status(400).json({ error: 'Informe seu nome completo para ser chamado na TV.' });
      return;
    }

    const result = enqueueCustomer({
      cpf: rawCpf || null,
      erpId,
      isNewCustomer: isNewCustomer || !erpId,
      fullName,
      sectorId,
      priority,
    });

    broadcastSync();
    res.status(201).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao entrar na fila.';
    res.status(400).json({ error: message });
  }
});

app.patch('/api/tickets/:id/name', (req, res) => {
  const ticketId = Number(req.params.id);
  const fullName = String(req.body?.fullName || '').trim();
  const current = getTicketById(ticketId);
  if (!current || fullName.length < 2) {
    res.status(400).json({ error: 'Nome inválido ou atendimento não encontrado.' });
    return;
  }

  const updated = updateTicketCustomerName(ticketId, fullName);
  if (current.cpf && current.erpId) {
    upsertErpCustomer({
      cpf: current.cpf,
      erpId: current.erpId,
      fullName,
    });
  }

  broadcastSync();
  res.json({ ticket: updated });
});

app.post('/api/tickets/call-next', (req, res) => {
  const deskId = String(req.body?.deskId || '').trim();
  const deskName = String(req.body?.deskName || '').trim();
  const attendantName =
    typeof req.body?.attendantName === 'string' ? req.body.attendantName : undefined;
  const sectorIds = Array.isArray(req.body?.sectorIds)
    ? req.body.sectorIds.map(String)
    : undefined;
  const specificTicketId = req.body?.specificTicketId
    ? Number(req.body.specificTicketId)
    : undefined;

  if (!deskId || !deskName) {
    res.status(400).json({ error: 'Selecione um Guichê antes de chamar.' });
    return;
  }

  const ticket = callNextTicket({
    deskId,
    deskName,
    attendantName,
    sectorIds,
    specificTicketId,
  });

  if (!ticket) {
    res.status(404).json({ error: 'Nenhum cliente aguardando nos setores selecionados.' });
    return;
  }

  const announcement: CallAnnouncement = {
    ticket,
    isRecall: false,
    announcedAt: new Date().toISOString(),
  };

  broadcastSync();
  io.emit('ticket:called', announcement);
  res.json({ ticket });
});

app.post('/api/tickets/:id/recall', (req, res) => {
  const ticketId = Number(req.params.id);
  const deskId = typeof req.body?.deskId === 'string' ? req.body.deskId : undefined;
  const deskName = typeof req.body?.deskName === 'string' ? req.body.deskName : undefined;
  const attendantName =
    typeof req.body?.attendantName === 'string' ? req.body.attendantName : undefined;

  const ticket = recallTicket(ticketId, deskId, deskName, attendantName);
  if (!ticket) {
    res.status(404).json({ error: 'Atendimento não encontrado para rechamada.' });
    return;
  }

  const announcement: CallAnnouncement = {
    ticket,
    isRecall: true,
    announcedAt: new Date().toISOString(),
  };

  broadcastSync();
  io.emit('ticket:called', announcement);
  res.json({ ticket });
});

app.patch('/api/tickets/:id/status', (req, res) => {
  const ticketId = Number(req.params.id);
  const status = String(req.body?.status || '');
  const allowed = ['in_service', 'completed', 'no_show', 'cancelled', 'waiting'];

  if (!allowed.includes(status)) {
    res.status(400).json({ error: 'Status inválido.' });
    return;
  }

  const ticket = updateTicketStatus(
    ticketId,
    status as 'in_service' | 'completed' | 'no_show' | 'cancelled' | 'waiting'
  );
  if (!ticket) {
    res.status(404).json({ error: 'Atendimento não encontrado.' });
    return;
  }

  broadcastSync();
  res.json({ ticket });
});

app.post('/api/tickets/:id/transfer', (req, res) => {
  try {
    const ticketId = Number(req.params.id);
    const targetSectorId = String(req.body?.targetSectorId || '');
    const newTicket = transferTicket(ticketId, targetSectorId);
    if (!newTicket) {
      res.status(404).json({ error: 'Atendimento não encontrado.' });
      return;
    }
    broadcastSync();
    res.json({ ticket: newTicket });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro ao transferir cliente.';
    res.status(400).json({ error: message });
  }
});

app.post('/api/queue/clear', (_req, res) => {
  clearWaitingQueue();
  broadcastSync();
  res.json({ ok: true });
});

app.get('/api/admin/config', (_req, res) => {
  res.json({
    sectors: getSectors(true),
    desks: getDesks(true),
    media: getTvMedia(true),
    settings: getSettings(),
  });
});

app.post('/api/admin/media', (req, res) => {
  const url = String(req.body?.url || '').trim();
  const title = String(req.body?.title || 'Banner TV').trim();
  const type = req.body?.type === 'video' ? 'video' : 'image';
  const durationSeconds = Number(req.body?.durationSeconds || 12);

  if (!url) {
    res.status(400).json({ error: 'Informe a URL da imagem ou vídeo.' });
    return;
  }

  const item = addTvMedia({ title, type, url, durationSeconds });
  broadcastSync();
  res.json({ item, media: getTvMedia(true) });
});

app.delete('/api/admin/media/:id', (req, res) => {
  deleteTvMedia(Number(req.params.id));
  broadcastSync();
  res.json({ media: getTvMedia(true) });
});

app.post('/api/admin/sectors', (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Informe o nome do setor.' });
    return;
  }
  const sector = saveSector({
    id: req.body?.id,
    name,
    description: req.body?.description,
    color: req.body?.color as SectorColor | undefined,
    active: req.body?.active,
  });
  broadcastSync();
  res.json({ sector, sectors: getSectors(true) });
});

app.post('/api/admin/desks', (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Informe o nome do guichê.' });
    return;
  }
  const desk = saveDesk({
    id: req.body?.id,
    name,
    defaultSectors: Array.isArray(req.body?.defaultSectors)
      ? req.body.defaultSectors.map(String)
      : undefined,
    active: req.body?.active,
  });
  broadcastSync();
  res.json({ desk, desks: getDesks(true) });
});

app.put('/api/admin/settings', (req, res) => {
  const settings = updateSettings({
    storeName: req.body?.storeName,
    strictCpfValidation: req.body?.strictCpfValidation,
    tvTickerMessage: req.body?.tvTickerMessage,
    erpApiUrl: req.body?.erpApiUrl,
    logoUrl: req.body?.logoUrl,
  });
  broadcastSync();
  res.json({ settings });
});

if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/api') ||
      req.path.startsWith('/socket.io') ||
      req.path.startsWith('/media')
    ) {
      next();
      return;
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

httpServer.listen(PORT, '0.0.0.0', () => {
  const ips = getLocalAddresses();
  const mainIp = ips[0] || 'localhost';
  console.log('\n============================================================');
  console.log('  SISTEMA DE SENHAS EM TEMPO REAL — LOJA ATIVA');
  console.log('============================================================');
  console.log(`  Local (neste PC):   http://localhost:${PORT}`);
  for (const ip of ips) {
    console.log(`  Rede Wi-Fi / LAN:   http://${ip}:${PORT}`);
  }
  console.log('------------------------------------------------------------');
  console.log(`  Tablet Recepção:    http://${mainIp}:${PORT}/totem`);
  console.log(`  Smart TV / Telão:   http://${mainIp}:${PORT}/tv`);
  console.log(`  PC Atendentes:      http://${mainIp}:${PORT}/atendente`);
  console.log('============================================================\n');
});
