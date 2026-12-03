import { useEffect, useMemo, useState } from 'react';
import {
  Accessibility,
  ArrowRightLeft,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Edit3,
  LogOut,
  Megaphone,
  Monitor,
  Play,
  Sparkles,
  UserPlus,
  UserX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useRealtimeQueue } from '../lib/socket';
import { getSectorStyle } from '../lib/colors';
import { cleanCpf, formatCpf } from '../shared/cpf';
import { BrandLogo, BrandMark } from '../components/BrandLogo';
import type { CpfLookupResponse, Desk, QueueTicket, TicketPriority } from '../shared/types';

const STORAGE_DESK_KEY = 'loja_senhas_desk';
const STORAGE_ATTENDANT_KEY = 'loja_senhas_attendant';
const STORAGE_SECTORS_KEY = 'loja_senhas_sectors';

function formatWaitMinutes(isoDate: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(isoDate).getTime()) / 1000));
  if (diffSec < 60) return 'agora';
  const mins = Math.floor(diffSec / 60);
  return `há ${mins} min`;
}

export function AttendantPage() {
  const [selectedDesk, setSelectedDesk] = useState<Desk | null>(null);
  const [attendantName, setAttendantName] = useState<string>(
    () => localStorage.getItem(STORAGE_ATTENDANT_KEY) || ''
  );
  const [selectedSectors, setSelectedSectors] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_SECTORS_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const { snapshot, connected } = useRealtimeQueue(
    undefined,
    selectedDesk ? { deskId: selectedDesk.id, attendantName } : null
  );

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string>('');
  const [copiedField, setCopiedField] = useState<'cpf' | 'erp' | null>(null);
  const [recallCooldown, setRecallCooldown] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [editedNameValue, setEditedNameValue] = useState('');
  const [showTransferMenu, setShowTransferMenu] = useState(false);

  // Modal de inclusão manual pela recepção/atendente
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualCpf, setManualCpf] = useState('');
  const [manualErpId, setManualErpId] = useState<string | null>(null);
  const [manualName, setManualName] = useState('');
  const [manualSectorId, setManualSectorId] = useState('');
  const [manualPriority, setManualPriority] = useState<TicketPriority>('normal');
  const [manualError, setManualError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  // Restaura mesa salva no computador do atendente
  useEffect(() => {
    if (!snapshot || selectedDesk) return;
    const savedDeskId = localStorage.getItem(STORAGE_DESK_KEY);
    if (savedDeskId) {
      const found = snapshot.desks.find((d) => d.id === savedDeskId);
      if (found) {
        setSelectedDesk(found);
      }
    }
  }, [snapshot, selectedDesk]);

  const handleSelectDesk = (desk: Desk) => {
    setSelectedDesk(desk);
    localStorage.setItem(STORAGE_DESK_KEY, desk.id);
    localStorage.setItem(STORAGE_ATTENDANT_KEY, attendantName.trim());
    const initialSectors = desk.defaultSectors.length > 0 ? desk.defaultSectors : [];
    setSelectedSectors(initialSectors);
    localStorage.setItem(STORAGE_SECTORS_KEY, JSON.stringify(initialSectors));
  };

  const handleChangeDesk = () => {
    localStorage.removeItem(STORAGE_DESK_KEY);
    setSelectedDesk(null);
  };

  const toggleSectorFilter = (sectorId: string) => {
    setSelectedSectors((prev) => {
      const next = prev.includes(sectorId)
        ? prev.filter((id) => id !== sectorId)
        : [...prev, sectorId];
      localStorage.setItem(STORAGE_SECTORS_KEY, JSON.stringify(next));
      return next;
    });
  };

  // Atendimento atual desta mesa
  const myActiveTicket: QueueTicket | null = useMemo(() => {
    if (!snapshot || !selectedDesk) return null;
    return snapshot.activeCalls.find((t) => t.deskId === selectedDesk.id) || null;
  }, [snapshot, selectedDesk]);

  // Fila filtrada pelos setores selecionados (vazio = todos os setores)
  const filteredWaiting = useMemo(() => {
    const all = snapshot?.waiting || [];
    if (selectedSectors.length === 0) return all;
    return all.filter((t) => selectedSectors.includes(t.sectorId));
  }, [snapshot, selectedSectors]);

  const showToast = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3000);
  };

  const handleCallNext = async (specificTicketId?: number) => {
    if (!selectedDesk || busy) return;
    setBusy(true);
    setShowTransferMenu(false);
    setEditingName(false);
    try {
      const res = await fetch('/api/tickets/call-next', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deskId: selectedDesk.id,
          deskName: selectedDesk.name,
          attendantName: attendantName.trim() || undefined,
          sectorIds: selectedSectors.length > 0 ? selectedSectors : undefined,
          specificTicketId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Nenhum cliente aguardando.');
      }
    } catch {
      showToast('Erro de conexão com o servidor.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecall = async () => {
    if (!myActiveTicket || !selectedDesk || recallCooldown) return;
    setRecallCooldown(true);
    setTimeout(() => setRecallCooldown(false), 3000);

    await fetch(`/api/tickets/${myActiveTicket.id}/recall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deskId: selectedDesk.id,
        deskName: selectedDesk.name,
        attendantName: attendantName.trim() || undefined,
      }),
    });
    showToast('Cliente chamado novamente na TV!');
  };

  const handleUpdateStatus = async (
    status: 'in_service' | 'completed' | 'no_show' | 'waiting'
  ) => {
    if (!myActiveTicket || busy) return;
    setBusy(true);
    setShowTransferMenu(false);
    try {
      await fetch(`/api/tickets/${myActiveTicket.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (targetSectorId: string) => {
    if (!myActiveTicket || busy) return;
    setBusy(true);
    setShowTransferMenu(false);
    try {
      const res = await fetch(`/api/tickets/${myActiveTicket.id}/transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetSectorId }),
      });
      if (res.ok) {
        showToast('Cliente encaminhado para a fila do próximo setor!');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCopyText = (value: string, type: 'cpf' | 'erp') => {
    navigator.clipboard?.writeText(value);
    setCopiedField(type);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const handleSaveEditedName = async () => {
    if (!myActiveTicket || editedNameValue.trim().length < 2) return;
    const res = await fetch(`/api/tickets/${myActiveTicket.id}/name`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName: editedNameValue }),
    });
    if (res.ok) {
      setEditingName(false);
      showToast('Nome atualizado com sucesso!');
    }
  };

  const handleManualEnqueue = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError('');
    const digits = cleanCpf(manualCpf);
    const res = await fetch('/api/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cpf: digits.length === 11 ? digits : null,
        erpId: manualErpId,
        isNewCustomer: !manualErpId,
        fullName: manualName,
        sectorId: manualSectorId || snapshot?.sectors[0]?.id,
        priority: manualPriority,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setManualError(data.error || 'Erro ao adicionar cliente.');
      return;
    }
    setManualCpf('');
    setManualErpId(null);
    setManualName('');
    setShowManualModal(false);
    showToast(`${data.ticket.customerName} adicionado à fila!`);
  };

  // TELA DE SELEÇÃO RÁPIDA DE MESA / GUICHÊ
  if (!selectedDesk) {
    return (
      <div className="min-h-dvh bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-3xl p-8 space-y-7 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-extrabold text-white">Acesso Rápido do Atendente</h1>
              <p className="text-sm text-slate-400">
                Selecione em qual Guichê você está atendendo agora
              </p>
            </div>
            <BrandLogo
              logoUrl={snapshot?.settings.logoUrl}
              storeName={snapshot?.settings.storeName}
              size="sm"
              theme="dark"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Seu Nome
            </label>
            <input
              type="text"
              value={attendantName}
              onChange={(e) => {
                setAttendantName(e.target.value);
                localStorage.setItem(STORAGE_ATTENDANT_KEY, e.target.value);
              }}
              placeholder="Ex: Nome do Atendente"
              className="w-full sm:max-w-sm px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-white focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
              Clique no seu Local de Atendimento para Entrar
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
              {(snapshot?.desks || []).map((desk) => (
                <button
                  key={desk.id}
                  type="button"
                  disabled={attendantName.trim().length < 2}
                  onClick={() => handleSelectDesk(desk)}
                  className="p-5 rounded-2xl bg-slate-950 hover:bg-amber-500/15 border border-slate-800 hover:border-amber-500/50 text-left transition-all group disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-slate-950 disabled:hover:border-slate-800"
                >
                  <p className="text-xl font-extrabold text-white group-hover:text-amber-300">
                    {desk.name}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {attendantName.trim().length < 2 ? 'Informe seu nome primeiro' : 'Clique para assumir'}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 flex flex-col">
      {/* Barra Superior */}
      <header className="px-6 py-3.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <BrandMark logoUrl={snapshot?.settings.logoUrl} className="h-8 shrink-0" />
          <div className="px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 font-extrabold text-base flex items-center gap-2">
            <Monitor className="w-4 h-4" />
            {selectedDesk.name}
          </div>

          {attendantName && (
            <span className="text-sm text-slate-400 hidden sm:inline">
              Atendente: <strong className="text-slate-200">{attendantName}</strong>
            </span>
          )}

          <button
            type="button"
            onClick={handleChangeDesk}
            className="text-xs font-semibold text-slate-400 hover:text-white inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-slate-800"
          >
            <LogOut className="w-3.5 h-3.5" /> Trocar Guichê
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
              connected
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                : 'bg-rose-500/15 text-rose-400 animate-pulse'
            }`}
          >
            {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {connected ? 'Tempo Real' : 'Reconectando'}
          </span>

          <button
            type="button"
            onClick={() => {
              setManualSectorId(snapshot?.sectors[0]?.id || '');
              setManualCpf('');
              setManualErpId(null);
              setManualName('');
              setManualError('');
              setShowManualModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
          >
            <UserPlus className="w-4 h-4 text-blue-400" />
            Incluir Cliente
          </button>
        </div>
      </header>

      {/* Filtro Rápido de Setores que esta mesa atende */}
      <div className="px-6 py-3 bg-slate-900/40 border-b border-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 mr-1">
            Atendendo setores:
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectedSectors([]);
              localStorage.setItem(STORAGE_SECTORS_KEY, '[]');
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              selectedSectors.length === 0
                ? 'bg-blue-600 text-white'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            Todos os Setores ({snapshot?.waiting.length ?? 0})
          </button>

          {(snapshot?.sectors || []).map((sector) => {
            const count = (snapshot?.waiting || []).filter((t) => t.sectorId === sector.id).length;
            const active = selectedSectors.includes(sector.id);
            return (
              <button
                key={sector.id}
                type="button"
                onClick={() => toggleSectorFilter(sector.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                  active
                    ? getSectorStyle(sector.color).badge
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {sector.name} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-400">
          <span>
            Atendidos hoje:{' '}
            <strong className="text-emerald-400">
              {snapshot?.statsToday.completedCount ?? 0}
            </strong>
          </span>
          <span>
            Espera média:{' '}
            <strong className="text-slate-200">
              {snapshot?.statsToday.avgWaitSeconds
                ? `${Math.max(1, Math.round(snapshot.statsToday.avgWaitSeconds / 60))} min`
                : '—'}
            </strong>
          </span>
        </div>
      </div>

      {feedback && (
        <div className="mx-6 mt-4 px-4 py-2.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-200 text-sm font-medium">
          {feedback}
        </div>
      )}

      {/* Grade Principal: Operação (Esquerda) + Fila ao Vivo (Direita) */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* COLUNA DE COMANDO DO ATENDENTE (7 colunas) */}
        <section className="lg:col-span-7 space-y-6">
          {/* Botão Gigante Chamar Próximo */}
          <button
            type="button"
            disabled={busy || filteredWaiting.length === 0}
            onClick={() => handleCallNext()}
            className="w-full py-6 px-8 rounded-3xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-white shadow-xl shadow-emerald-600/20 disabled:shadow-none transition-all flex items-center justify-between group cursor-pointer disabled:cursor-not-allowed"
          >
            <div className="flex items-center gap-4 text-left">
              <div className="w-14 h-14 rounded-2xl bg-white/15 flex items-center justify-center">
                <Megaphone className="w-7 h-7" />
              </div>
              <div>
                <p className="text-2xl font-black tracking-tight">Chamar Próximo Cliente</p>
                <p className="text-sm opacity-90">
                  {filteredWaiting.length > 0
                    ? `Próximo: ${filteredWaiting[0].customerName} (${filteredWaiting[0].sectorName})`
                    : 'Nenhum cliente aguardando nos setores selecionados'}
                </p>
              </div>
            </div>
            <span className="px-4 py-2 rounded-2xl bg-black/20 font-extrabold text-lg">
              {filteredWaiting.length} na fila
            </span>
          </button>

          {/* Card do Cliente em Atendimento Nesta Mesa */}
          {myActiveTicket ? (
            <div className="bg-slate-900 border-2 border-emerald-500/40 rounded-3xl p-6 sm:p-8 space-y-6 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider ${
                      myActiveTicket.status === 'in_service'
                        ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 animate-pulse'
                    }`}
                  >
                    {myActiveTicket.status === 'in_service'
                      ? 'Em Atendimento'
                      : `Chamando na TV (${myActiveTicket.callCount}x)`}
                  </span>

                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold border ${
                      getSectorStyle(myActiveTicket.sectorColor).badge
                    }`}
                  >
                    {myActiveTicket.sectorName}
                  </span>

                  {myActiveTicket.priority === 'preferential' && (
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 inline-flex items-center gap-1">
                      <Accessibility className="w-3.5 h-3.5" />
                      Preferencial
                    </span>
                  )}

                  {myActiveTicket.isNewCustomer && !myActiveTicket.erpId && (
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-cyan-500/20 text-cyan-300 border border-cyan-400/40 inline-flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      Cliente Novo / Sem Cadastro
                    </span>
                  )}
                </div>

                <span className="text-xs text-slate-400 inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Chegou {formatWaitMinutes(myActiveTicket.createdAt, nowMs)}
                </span>
              </div>

              {/* Nome Completo + ID ERP + CPF */}
              <div className="space-y-4">
                {editingName ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={editedNameValue}
                      onChange={(e) => setEditedNameValue(e.target.value)}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-blue-500 text-xl font-bold text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveEditedName}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-sm"
                    >
                      Salvar
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingName(false)}
                      className="px-3 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-sm"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-3xl font-black text-white leading-tight">
                      {myActiveTicket.customerName}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setEditedNameValue(myActiveTicket.customerName);
                        setEditingName(true);
                      }}
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white"
                      title="Corrigir nome exibido"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Blocos de Dados ERP e CPF com cópia rápida em 1 clique */}
                <div className="flex flex-wrap items-center gap-3">
                  {myActiveTicket.erpId ? (
                    <div className="inline-flex items-center gap-2.5 bg-emerald-950/50 border border-emerald-500/40 rounded-2xl px-4 py-2.5">
                      <Database className="w-4 h-4 text-emerald-400" />
                      <span className="text-xs text-emerald-300 font-semibold">ID IXC:</span>
                      <span className="font-mono font-black text-white text-base">
                        {myActiveTicket.erpId}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(myActiveTicket.erpId!, 'erp')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-xs font-bold text-emerald-200 inline-flex items-center gap-1 transition-colors"
                        title="Copiar ID do cliente para buscar no ERP"
                      >
                        {copiedField === 'erp' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-300" /> Copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> Copiar ID
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-2 bg-cyan-950/50 border border-cyan-500/35 rounded-2xl px-4 py-2.5">
                      <UserPlus className="w-4 h-4 text-cyan-400" />
                      <span className="text-xs font-bold text-cyan-200">
                        Sem ID IXC (Novo Cadastro / Contratação)
                      </span>
                    </div>
                  )}

                  {myActiveTicket.cpf ? (
                    <div className="inline-flex items-center gap-2.5 bg-slate-950 border border-slate-800 rounded-2xl px-4 py-2.5">
                      <span className="text-xs text-slate-400">CPF:</span>
                      <span className="font-mono font-bold text-slate-200 text-base">
                        {formatCpf(myActiveTicket.cpf)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(myActiveTicket.cpf!, 'cpf')}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-blue-300 inline-flex items-center gap-1.5 transition-colors"
                        title="Copiar números do CPF"
                      >
                        {copiedField === 'cpf' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" /> Copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> Copiar CPF
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-500 bg-slate-950 border border-slate-800/80 px-3.5 py-2.5 rounded-2xl">
                      CPF não informado no totem
                    </span>
                  )}
                </div>
              </div>

              {/* Botões de Ação do Atendimento */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  disabled={recallCooldown}
                  onClick={handleRecall}
                  className="py-3.5 px-4 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-50 border border-amber-500/40 text-amber-200 font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <BellRing className="w-4 h-4" />
                  {recallCooldown ? 'Chamando na TV...' : 'Chamar Novamente na TV'}
                </button>

                {myActiveTicket.status === 'called' ? (
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus('in_service')}
                    className="py-3.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Play className="w-4 h-4" />
                    Confirmar Presença / Iniciar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus('completed')}
                    className="py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Finalizar Atendimento
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowTransferMenu((v) => !v)}
                  className="py-3 px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <ArrowRightLeft className="w-4 h-4 text-purple-400" />
                  Encaminhar p/ Outro Setor
                </button>

                <div className="flex gap-2">
                  {myActiveTicket.status === 'called' && (
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus('completed')}
                      className="flex-1 py-3 px-3 rounded-2xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 font-semibold text-sm inline-flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" /> Concluir
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus('no_show')}
                    className="flex-1 py-3 px-3 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-semibold text-sm inline-flex items-center justify-center gap-1.5"
                  >
                    <UserX className="w-4 h-4" /> Ausente
                  </button>
                </div>
              </div>

              {/* Submenu rápido para transferir cliente */}
              {showTransferMenu && (
                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    Enviar {myActiveTicket.customerName} diretamente para a fila de:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(snapshot?.sectors || [])
                      .filter((s) => s.id !== myActiveTicket.sectorId)
                      .map((sector) => (
                        <button
                          key={sector.id}
                          type="button"
                          onClick={() => handleTransfer(sector.id)}
                          className={`px-4 py-2 rounded-xl text-xs font-bold border ${
                            getSectorStyle(sector.color).badge
                          } hover:opacity-90`}
                        >
                          → {sector.name}
                        </button>
                      ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-slate-900/50 border border-slate-800/80 rounded-3xl p-10 text-center space-y-2">
              <p className="text-lg font-bold text-slate-300">
                O {selectedDesk.name} está livre no momento
              </p>
              <p className="text-sm text-slate-500">
                Clique em <strong>Chamar Próximo Cliente</strong> acima quando estiver pronto para
                atender.
              </p>
            </div>
          )}
        </section>

        {/* COLUNA DA FILA DE ESPERA AO VIVO (5 colunas) */}
        <aside className="lg:col-span-5 bg-slate-900/70 border border-slate-800 rounded-3xl p-6 flex flex-col max-h-[78vh]">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-extrabold text-white">Fila de Espera em Tempo Real</h3>
              <p className="text-xs text-slate-400">
                {selectedSectors.length === 0
                  ? 'Mostrando todos os setores da loja'
                  : 'Filtrada pelos seus setores selecionados'}
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-blue-500/15 text-blue-300 text-xs font-extrabold">
              {filteredWaiting.length} aguardando
            </span>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
            {filteredWaiting.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-500">
                Nenhum cliente aguardando na fila neste momento.
              </div>
            ) : (
              filteredWaiting.map((ticket, index) => (
                <div
                  key={ticket.id}
                  className="bg-slate-950 border border-slate-800/90 hover:border-slate-700 rounded-2xl p-4 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-mono font-bold text-slate-500">
                        {index + 1}º
                      </span>
                      {ticket.priority === 'preferential' && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[11px] font-bold inline-flex items-center gap-1">
                          <Accessibility className="w-3 h-3" /> Pref
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                          getSectorStyle(ticket.sectorColor).badge
                        }`}
                      >
                        {ticket.sectorName}
                      </span>

                      {ticket.erpId ? (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 text-[11px] font-mono font-bold">
                          ID IXC: {ticket.erpId}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/25 text-[11px] font-bold">
                          Sem Cadastro
                        </span>
                      )}

                      <span className="text-[11px] text-slate-500">
                        {formatWaitMinutes(ticket.createdAt, nowMs)}
                      </span>
                    </div>

                    <p className="font-bold text-slate-100 truncate text-base">
                      {ticket.customerName}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCallNext(ticket.id)}
                    className="shrink-0 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white text-xs font-bold transition-colors"
                  >
                    Chamar
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>
      </main>

      {/* Modal de Inclusão Manual Rápida pela Recepção/Atendente */}
      {showManualModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-md p-6 space-y-5 shadow-2xl">
            <h3 className="text-lg font-bold text-white">Adicionar Cliente à Fila</h3>
            <form onSubmit={handleManualEnqueue} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  CPF do Cliente (opcional para cliente sem cadastro)
                </label>
                <input
                  type="text"
                  value={formatCpf(manualCpf)}
                  onChange={async (e) => {
                    const digits = cleanCpf(e.target.value);
                    setManualCpf(digits);
                    setManualErpId(null);
                    if (digits.length === 11) {
                      const r = await fetch('/api/customers/validate-cpf', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ cpf: digits }),
                      });
                      if (r.ok) {
                        const d = (await r.json()) as CpfLookupResponse;
                        if (d.found && d.customer) {
                          setManualName(d.customer.fullName);
                          setManualErpId(d.customer.erpId);
                        }
                      }
                    }
                  }}
                  placeholder="000.000.000-00"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono focus:border-blue-500 focus:outline-none"
                />
                {manualErpId && (
                  <p className="text-xs text-emerald-400 mt-1 font-semibold">
                    Localizado — ID IXC: {manualErpId}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Nome Completo</label>
                <input
                  type="text"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Ex: Nome Completo do Cliente"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Setor</label>
                  <select
                    value={manualSectorId}
                    onChange={(e) => setManualSectorId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm"
                  >
                    {(snapshot?.sectors || []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Prioridade</label>
                  <select
                    value={manualPriority}
                    onChange={(e) => setManualPriority(e.target.value as TicketPriority)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-sm"
                  >
                    <option value="normal">Normal</option>
                    <option value="preferential">Preferencial</option>
                  </select>
                </div>
              </div>

              {manualError && <p className="text-xs text-rose-400 font-medium">{manualError}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowManualModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-sm font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold"
                >
                  Colocar na Fila
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
