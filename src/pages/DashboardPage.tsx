import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Accessibility,
  Activity,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Layers,
  Maximize2,
  Minimize2,
  Monitor,
  RefreshCw,
  Search,
  Settings,
  Timer,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useFullscreen, useRealtimeQueue } from '../lib/socket';
import { getSectorStyle } from '../lib/colors';
import { formatCpf } from '../shared/cpf';
import { AdminModal } from '../components/AdminModal';
import { BrandMark } from '../components/BrandLogo';
import type { DashboardData, QueueTicket, TicketStatus } from '../shared/types';

type DatePreset = 'today' | 'yesterday' | '7d' | '30d' | 'custom';

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Formata cronômetro ao vivo segundo a segundo (ex: 04:18 ou 01:12:05) */
function formatLiveClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

/** Formata médias históricas de forma legível */
function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '00:00';
  return formatLiveClock(seconds);
}

function getTicketWaitSec(t: QueueTicket): number {
  if (!t.calledAt) return 0;
  return Math.max(
    0,
    Math.round((new Date(t.calledAt).getTime() - new Date(t.createdAt).getTime()) / 1000)
  );
}

function getTicketServiceSec(t: QueueTicket): number {
  const start = t.startedAt || t.calledAt;
  if (!start || !t.completedAt || t.status !== 'completed') return 0;
  return Math.max(
    0,
    Math.round((new Date(t.completedAt).getTime() - new Date(start).getTime()) / 1000)
  );
}

/**
 * Regra de negócio de SLA:
 * - Até 5 min (<= 300s): Verde
 * - Acima de 5 min até 10 min (301s a 600s): Laranja
 * - Acima de 10 min (> 600s): Vermelho
 */
function slaBadgeClass(seconds: number): string {
  if (seconds > 600) return 'text-rose-300 bg-rose-500/20 border-rose-500/55';
  if (seconds > 300) return 'text-orange-300 bg-orange-500/20 border-orange-500/55';
  return 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35';
}

function slaTextClass(seconds: number): string {
  if (seconds > 600) return 'text-rose-400';
  if (seconds > 300) return 'text-orange-400';
  return 'text-emerald-400';
}

function slaCardClass(seconds: number, hasActivity: boolean): string {
  if (!hasActivity) return 'bg-slate-900/55 border-slate-800/80';
  if (seconds > 600) {
    return 'bg-rose-950/25 border-rose-500/60 shadow-lg shadow-rose-500/10';
  }
  if (seconds > 300) {
    return 'bg-orange-950/20 border-orange-500/55 shadow-lg shadow-orange-500/10';
  }
  return 'bg-emerald-950/15 border-emerald-500/40';
}

function slaDotClass(seconds: number, hasActivity: boolean): string {
  if (!hasActivity) return 'bg-slate-700';
  if (seconds > 600) {
    return 'bg-rose-500 animate-pulse shadow-[0_0_10px_rgba(244,63,94,0.9)]';
  }
  if (seconds > 300) {
    return 'bg-orange-400 animate-pulse shadow-[0_0_10px_rgba(251,146,60,0.85)]';
  }
  return 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.85)]';
}

const STATUS_META: Record<TicketStatus, { label: string; badge: string }> = {
  waiting: {
    label: 'Aguardando',
    badge: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  },
  called: {
    label: 'Chamando na TV',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  },
  in_service: {
    label: 'Em Atendimento',
    badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
  },
  completed: {
    label: 'Concluído',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  no_show: {
    label: 'Ausente',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
  cancelled: {
    label: 'Cancelado',
    badge: 'bg-slate-700/40 text-slate-400 border-slate-700',
  },
};

export function DashboardPage() {
  const { snapshot, connected } = useRealtimeQueue();
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  // Offset entre o relógio do servidor e o navegador para cronômetros exatos em tempo real
  const clockOffsetRef = useRef(0);
  useEffect(() => {
    if (snapshot?.serverTime) {
      clockOffsetRef.current = new Date(snapshot.serverTime).getTime() - Date.now();
    }
  }, [snapshot?.serverTime]);

  const [liveNowMs, setLiveNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setLiveNowMs(Date.now() + clockOffsetRef.current);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const [preset, setPreset] = useState<DatePreset>('today');
  const [startDate, setStartDate] = useState(() => toLocalYmd(new Date()));
  const [endDate, setEndDate] = useState(() => toLocalYmd(new Date()));
  const [sectorFilter, setSectorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);

  const applyPreset = (p: DatePreset) => {
    setPreset(p);
    const now = new Date();
    if (p === 'today') {
      const ymd = toLocalYmd(now);
      setStartDate(ymd);
      setEndDate(ymd);
    } else if (p === 'yesterday') {
      const y = new Date(now);
      y.setDate(now.getDate() - 1);
      const ymd = toLocalYmd(y);
      setStartDate(ymd);
      setEndDate(ymd);
    } else if (p === '7d') {
      const past = new Date(now);
      past.setDate(now.getDate() - 6);
      setStartDate(toLocalYmd(past));
      setEndDate(toLocalYmd(now));
    } else if (p === '30d') {
      const past = new Date(now);
      past.setDate(now.getDate() - 29);
      setStartDate(toLocalYmd(past));
      setEndDate(toLocalYmd(now));
    }
  };

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        startDate,
        endDate,
        ...(sectorFilter ? { sectorId: sectorFilter } : {}),
      });
      const res = await fetch(`/api/dashboard?${params.toString()}`);
      if (res.ok) {
        const json = (await res.json()) as DashboardData;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, sectorFilter]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard, snapshot?.serverTime]);

  // =========================================================================
  // MÉTRICAS EM TEMPO REAL (CALCULADAS SEGUNDO A SEGUNDO SOBRE O SNAPSHOT)
  // =========================================================================
  const liveWaiting = snapshot?.waiting || [];
  const liveActive = snapshot?.activeCalls || [];
  const sectors = snapshot?.sectors || [];

  const liveMetrics = useMemo(() => {
    // Tempos de espera de quem está aguardando AGORA
    let waitSum = 0;
    let maxWait = 0;
    let prefWaiting = 0;
    for (const w of liveWaiting) {
      if (w.priority === 'preferential') prefWaiting++;
      const sec = Math.max(0, Math.floor((liveNowMs - new Date(w.createdAt).getTime()) / 1000));
      waitSum += sec;
      if (sec > maxWait) maxWait = sec;
    }
    const avgWaitNow = liveWaiting.length > 0 ? Math.round(waitSum / liveWaiting.length) : 0;

    // Tempos de atendimento de quem está nos guichês AGORA
    let serviceSum = 0;
    let maxService = 0;
    let inServiceCount = 0;
    let callingCount = 0;
    for (const a of liveActive) {
      if (a.status === 'in_service') inServiceCount++;
      else callingCount++;
      const refIso = a.startedAt || a.calledAt || a.createdAt;
      const sec = Math.max(0, Math.floor((liveNowMs - new Date(refIso).getTime()) / 1000));
      serviceSum += sec;
      if (sec > maxService) maxService = sec;
    }
    const avgServiceNow = liveActive.length > 0 ? Math.round(serviceSum / liveActive.length) : 0;

    // Mapa em tempo real de TODOS os setores
    const sectorStatsMap = new Map(
      (data?.bySector || []).map((s) => [s.sectorId, s])
    );

    const sectorCards = sectors.map((sec) => {
      const secWaiting = liveWaiting.filter((t) => t.sectorId === sec.id);
      const secActive = liveActive.filter((t) => t.sectorId === sec.id);

      let secMaxWaitNow = 0;
      let secWaitNowSum = 0;
      for (const w of secWaiting) {
        const s = Math.max(0, Math.floor((liveNowMs - new Date(w.createdAt).getTime()) / 1000));
        secWaitNowSum += s;
        if (s > secMaxWaitNow) secMaxWaitNow = s;
      }
      const secAvgWaitNow =
        secWaiting.length > 0 ? Math.round(secWaitNowSum / secWaiting.length) : 0;

      let secServiceNowSum = 0;
      let secMaxServiceNow = 0;
      for (const a of secActive) {
        const refIso = a.startedAt || a.calledAt || a.createdAt;
        const s = Math.max(0, Math.floor((liveNowMs - new Date(refIso).getTime()) / 1000));
        secServiceNowSum += s;
        if (s > secMaxServiceNow) secMaxServiceNow = s;
      }
      const secAvgServiceNow =
        secActive.length > 0 ? Math.round(secServiceNowSum / secActive.length) : 0;

      const hist = sectorStatsMap.get(sec.id);

      return {
        sector: sec,
        waitingCount: secWaiting.length,
        activeCount: secActive.length,
        activeDesks: secActive.map((a) => a.deskName).filter(Boolean) as string[],
        maxWaitNow: secMaxWaitNow,
        avgWaitNow: secAvgWaitNow,
        avgServiceNow: secAvgServiceNow,
        maxServiceNow: secMaxServiceNow,
        completedToday: hist?.completed ?? 0,
        avgWaitHistory: hist?.avgWaitSeconds ?? 0,
        avgServiceHistory: hist?.avgServiceSeconds ?? 0,
      };
    });

    return {
      waitingCount: liveWaiting.length,
      prefWaiting,
      activeCount: liveActive.length,
      inServiceCount,
      callingCount,
      maxWaitNow: maxWait,
      avgWaitNow,
      avgServiceNow,
      maxServiceNow: maxService,
      sectorCards,
    };
  }, [liveWaiting, liveActive, sectors, liveNowMs, data?.bySector]);

  const filteredTickets = useMemo(() => {
    const list = data?.tickets || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.customerName.toLowerCase().includes(q) ||
        (t.cpf && t.cpf.includes(q.replace(/\D/g, ''))) ||
        (t.erpId && t.erpId.toLowerCase().includes(q)) ||
        (t.deskName && t.deskName.toLowerCase().includes(q)) ||
        (t.attendantName && t.attendantName.toLowerCase().includes(q))
      );
    });
  }, [data?.tickets, statusFilter, searchQuery]);

  const handleExportCsv = () => {
    if (!filteredTickets.length) return;
    const header = [
      'ID',
      'Data/Hora Chegada',
      'Cliente',
      'CPF',
      'ID ERP',
      'Perfil',
      'Prioridade',
      'Setor',
      'Guiche',
      'Atendente',
      'Status',
      'Tempo Espera (seg)',
      'Tempo Atendimento (seg)',
    ];

    const rows = filteredTickets.map((t) => [
      t.id,
      new Date(t.createdAt).toLocaleString('pt-BR'),
      `"${t.customerName.replace(/"/g, '""')}"`,
      t.cpf ? formatCpf(t.cpf) : '',
      t.erpId || '',
      t.erpId && !t.isNewCustomer ? 'Cliente ERP' : 'Novo / Sem Cadastro',
      t.priority === 'preferential' ? 'Preferencial' : 'Convencional',
      `"${t.sectorName}"`,
      `"${t.deskName || ''}"`,
      `"${t.attendantName || ''}"`,
      STATUS_META[t.status]?.label || t.status,
      getTicketWaitSec(t),
      getTicketServiceSec(t),
    ]);

    const csvContent =
      '\uFEFF' + [header.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-atendimentos-${startDate}-a-${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = data?.summary;
  const maxHourCount = Math.max(1, ...(data?.byHour.map((h) => h.count) || [1]));

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 flex flex-col">
      {/* Cabeçalho Operacional */}
      <header className="px-6 py-3.5 bg-slate-900/95 border-b border-slate-800 sticky top-0 z-30 backdrop-blur">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <BrandMark logoUrl={snapshot?.settings.logoUrl} className="h-9 shrink-0" />
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-white">
                Monitoramento em Tempo Real
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border ${
                connected
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-300 border-rose-500/30 animate-pulse'
              }`}
            >
              {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {connected ? 'Tempo Real Ativo' : 'Reconectando'}
            </span>

            <span className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-sm font-bold text-slate-200">
              {new Date(liveNowMs).toLocaleTimeString('pt-BR')}
            </span>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition-colors"
              title={isFullscreen ? 'Sair da Tela Cheia' : 'Ativar Tela Cheia'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-4 h-4 text-emerald-400" />
                  Sair Tela Cheia
                </>
              ) : (
                <>
                  <Maximize2 className="w-4 h-4 text-emerald-400" />
                  Tela Cheia
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowAdminModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white transition-colors"
            >
              <Settings className="w-4 h-4" />
              Mídia TV & Opções
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-5 py-4 space-y-5">
        {/* Legenda clara da Regra de Negócio (SLA de Tempos) */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-xl px-4 py-2 text-xs">
          <span className="font-bold text-slate-300 uppercase tracking-wider text-[11px]">
            Regra de Tempo (SLA):
          </span>
          <div className="flex flex-wrap items-center gap-4 font-semibold text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-emerald-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              Até 5 min
            </span>
            <span className="inline-flex items-center gap-1.5 text-orange-300">
              <span className="w-2 h-2 rounded-full bg-orange-400" />
              5 a 10 min
            </span>
            <span className="inline-flex items-center gap-1.5 text-rose-300">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              Acima de 10 min
            </span>
          </div>
        </div>

        {/* ================================================================= */}
        {/* BLOCO 1: KPIS COMPACTOS EM TEMPO REAL ( SEGUNDO A SEGUNDO )       */}
        {/* ================================================================= */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* KPI 1: Clientes Aguardando Agora */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Aguardando Agora
              </span>
              <Users className="w-4 h-4 text-amber-400" />
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-white tabular-nums">
                {liveMetrics.waitingCount}
              </span>
              {liveMetrics.prefWaiting > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                  {liveMetrics.prefWaiting} pref.
                </span>
              )}
            </div>

            <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Espera média:</span>
              <span
                className={`font-mono font-extrabold ${
                  liveMetrics.waitingCount > 0
                    ? slaTextClass(liveMetrics.avgWaitNow)
                    : 'text-slate-500'
                }`}
              >
                {liveMetrics.waitingCount > 0 ? formatLiveClock(liveMetrics.avgWaitNow) : '00:00'}
              </span>
            </div>
          </div>

          {/* KPI 2: Clientes em Atendimento Agora */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Em Atendimento
              </span>
              <Monitor className="w-4 h-4 text-cyan-400" />
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-white tabular-nums">
                {liveMetrics.activeCount}
              </span>
              <span className="text-[11px] text-slate-400">
                / {snapshot?.desks.length ?? 12} guichês
              </span>
            </div>

            <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
              <span className="text-slate-400">
                {liveMetrics.inServiceCount} mesa • {liveMetrics.callingCount} TV
              </span>
              <span
                className={`font-mono font-extrabold ${
                  liveMetrics.activeCount > 0
                    ? slaTextClass(liveMetrics.avgServiceNow)
                    : 'text-slate-500'
                }`}
              >
                {liveMetrics.activeCount > 0 ? formatLiveClock(liveMetrics.avgServiceNow) : '00:00'}
              </span>
            </div>
          </div>

          {/* KPI 3: Maior Espera em Tempo Real + TME */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Maior Espera Agora
              </span>
              <Clock className="w-4 h-4 text-emerald-400" />
            </div>

            <div>
              <span
                className={`inline-block px-2.5 py-0.5 rounded-lg border font-mono text-xl font-black tabular-nums ${
                  liveMetrics.waitingCount > 0
                    ? slaBadgeClass(liveMetrics.maxWaitNow)
                    : 'text-slate-400 bg-slate-950 border-slate-800'
                }`}
              >
                {liveMetrics.waitingCount > 0 ? formatLiveClock(liveMetrics.maxWaitNow) : '00:00'}
              </span>
            </div>

            <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
              <span className="text-slate-400">TME hoje:</span>
              <span
                className={`font-mono font-bold ${
                  (snapshot?.statsToday.avgWaitSeconds ?? 0) > 0
                    ? slaTextClass(snapshot?.statsToday.avgWaitSeconds ?? 0)
                    : 'text-slate-300'
                }`}
              >
                {formatDuration(snapshot?.statsToday.avgWaitSeconds ?? 0)}
              </span>
            </div>
          </div>

          {/* KPI 4: Tempo de Atendimento + Concluídos Hoje */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Maior Atendimento
              </span>
              <Timer className="w-4 h-4 text-purple-400" />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-block px-2.5 py-0.5 rounded-lg border font-mono text-xl font-black tabular-nums ${
                  liveMetrics.activeCount > 0
                    ? slaBadgeClass(liveMetrics.maxServiceNow)
                    : 'text-slate-400 bg-slate-950 border-slate-800'
                }`}
              >
                {liveMetrics.activeCount > 0
                  ? formatLiveClock(liveMetrics.maxServiceNow)
                  : '00:00'}
              </span>

              <span className="text-[11px] text-slate-400 font-mono">
                TMA: <strong className="text-slate-200">{formatDuration(summary?.avgServiceSeconds ?? 0)}</strong>
              </span>
            </div>

            <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Concluídos hoje:</span>
              <span className="font-extrabold text-emerald-400">
                {snapshot?.statsToday.completedCount ?? 0}
              </span>
            </div>
          </div>
        </section>



        {/* ================================================================= */}
        {/* BLOCO 2 (PRINCIPAL): TODOS OS SETORES EM TEMPO REAL               */}
        {/* ================================================================= */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-400" />
              <h2 className="text-base font-extrabold text-white">
                Atendimento em Tempo Real por Setor
              </h2>
            </div>
            <span className="text-[11px] text-slate-400">
              Todos os {liveMetrics.sectorCards.length} setores ao vivo
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {liveMetrics.sectorCards.map((item) => {
              const hasActive = item.activeCount > 0;
              const hasWaiting = item.waitingCount > 0;
              const hasAny = hasWaiting || hasActive;
              const sectorWorstSec = hasWaiting
                ? Math.max(item.maxWaitNow, item.maxServiceNow)
                : item.maxServiceNow;

              return (
                <div
                  key={item.sector.id}
                  className={`rounded-2xl border-2 p-3.5 flex flex-col justify-between space-y-3 transition-all ${slaCardClass(
                    sectorWorstSec,
                    hasAny
                  )}`}
                >
                  {/* Cabeçalho do Setor */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-white leading-snug">
                        {item.sector.name}
                      </h3>
                      <p className="text-[10px] text-slate-400">
                        {item.completedToday} concluídos
                      </p>
                    </div>

                    <span
                      className={`w-3 h-3 rounded-full shrink-0 mt-0.5 ${slaDotClass(
                        sectorWorstSec,
                        hasAny
                      )}`}
                    />
                  </div>

                  {/* Contadores ao vivo compactos: Aguardando vs Em Atendimento */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-2 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase text-slate-400">Fila</span>
                      <span
                        className={`text-lg font-black tabular-nums ${
                          hasWaiting ? slaTextClass(item.maxWaitNow) : 'text-slate-500'
                        }`}
                      >
                        {item.waitingCount}
                      </span>
                    </div>

                    <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-2 flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase text-slate-400">Atend.</span>
                      <span
                        className={`text-lg font-black tabular-nums ${
                          hasActive ? slaTextClass(item.avgServiceNow) : 'text-slate-500'
                        }`}
                      >
                        {item.activeCount}
                      </span>
                    </div>
                  </div>

                  {/* Tempos em Tempo Real do Setor */}
                  <div className="bg-slate-950/90 border border-slate-800/90 rounded-xl p-2.5 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Maior espera:</span>
                      <span
                        className={`px-1.5 py-0.5 rounded border font-mono font-extrabold tabular-nums ${
                          hasWaiting
                            ? slaBadgeClass(item.maxWaitNow)
                            : 'text-slate-600 border-transparent'
                        }`}
                      >
                        {hasWaiting ? formatLiveClock(item.maxWaitNow) : '00:00'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Tempo atend.:</span>
                      <span
                        className={`px-1.5 py-0.5 rounded border font-mono font-extrabold tabular-nums ${
                          hasActive
                            ? slaBadgeClass(item.avgServiceNow)
                            : 'text-slate-600 border-transparent'
                        }`}
                      >
                        {hasActive ? formatLiveClock(item.avgServiceNow) : '00:00'}
                      </span>
                    </div>

                    <div className="pt-1 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400">
                      <span>TME: {formatDuration(item.avgWaitHistory)}</span>
                      <span>TMA: {formatDuration(item.avgServiceHistory)}</span>
                    </div>

                    {item.activeDesks.length > 0 && (
                      <p className="text-[10px] text-slate-300 font-semibold truncate">
                        {item.activeDesks.join(', ')}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ================================================================= */}
        {/* BLOCO 3: LISTAS AO VIVO COM CRONÔMETROS INDIVIDUAIS               */}
        {/* ================================================================= */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Clientes em Atendimento Agora */}
          <div className="bg-slate-900/85 border border-slate-800 rounded-3xl p-6 flex flex-col max-h-[520px]">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <Monitor className="w-5 h-5 text-cyan-400" />
                <h2 className="text-base font-extrabold text-white">
                  Em Atendimento Agora nos Guichês
                </h2>
              </div>
              <span className="px-3 py-1 rounded-full bg-cyan-500/15 text-cyan-300 text-xs font-extrabold">
                {liveActive.length} ativos
              </span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {liveActive.length === 0 ? (
                <div className="py-14 text-center text-sm text-slate-500">
                  Nenhum cliente em atendimento nos guichês neste exato momento.
                </div>
              ) : (
                liveActive.map((ticket) => {
                  const refIso = ticket.startedAt || ticket.calledAt || ticket.createdAt;
                  const elapsedSec = Math.max(
                    0,
                    Math.floor((liveNowMs - new Date(refIso).getTime()) / 1000)
                  );
                  const waitedBeforeCall = getTicketWaitSec(ticket);

                  return (
                    <div
                      key={ticket.id}
                      className="bg-slate-950 border border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-xs font-extrabold">
                            {ticket.deskName}
                          </span>
                          {ticket.attendantName && (
                            <span className="text-xs text-slate-400 font-semibold">
                              • {ticket.attendantName}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                              getSectorStyle(ticket.sectorColor).badge
                            }`}
                          >
                            {ticket.sectorName}
                          </span>
                        </div>

                        <p className="font-bold text-white truncate text-sm sm:text-base">
                          {ticket.customerName}
                        </p>

                        <p className="text-[11px] text-slate-400">
                          {ticket.status === 'called' ? 'Chamando no telão' : 'Em atendimento'} •
                          Esperou {formatLiveClock(waitedBeforeCall)}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-[10px] uppercase font-bold text-slate-400">Duração</p>
                        <span
                          className={`inline-block mt-0.5 px-3 py-1.5 rounded-xl border font-mono text-base font-black tabular-nums ${slaBadgeClass(
                            elapsedSec
                          )}`}
                        >
                          {formatLiveClock(elapsedSec)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Clientes Aguardando na Fila Agora */}
          <div className="bg-slate-900/85 border border-slate-800 rounded-3xl p-6 flex flex-col max-h-[520px]">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <Clock className="w-5 h-5 text-amber-400" />
                <h2 className="text-base font-extrabold text-white">
                  Clientes Aguardando na Fila Agora
                </h2>
              </div>
              <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 text-xs font-extrabold">
                {liveWaiting.length} na fila
              </span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {liveWaiting.length === 0 ? (
                <div className="py-14 text-center text-sm text-slate-500">
                  Fila zerada! Nenhum cliente aguardando neste momento.
                </div>
              ) : (
                liveWaiting.map((ticket, index) => {
                  const waitSec = Math.max(
                    0,
                    Math.floor((liveNowMs - new Date(ticket.createdAt).getTime()) / 1000)
                  );

                  return (
                    <div
                      key={ticket.id}
                      className="bg-slate-950 border border-slate-800 rounded-2xl p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-mono font-extrabold text-slate-400">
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
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[11px] font-mono font-bold">
                              ID IXC: {ticket.erpId}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 text-[11px] font-bold">
                              Novo
                            </span>
                          )}
                        </div>

                        <p className="font-bold text-white truncate text-sm sm:text-base">
                          {ticket.customerName}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-[10px] uppercase font-bold text-slate-400">Aguardando</p>
                        <span
                          className={`inline-block mt-0.5 px-3 py-1.5 rounded-xl border font-mono text-base font-black tabular-nums ${slaBadgeClass(
                            waitSec
                          )}`}
                        >
                          {formatLiveClock(waitSec)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* BLOCO 4: HISTÓRICO, HORÁRIOS, GUICHÊS E EXPORTAÇÃO                */}
        {/* ================================================================= */}
        <section className="pt-4 border-t border-slate-800/80 space-y-6">
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-300 mr-2">
                <BarChart3 className="w-4 h-4 text-purple-400" />
                Histórico do Período:
              </span>
              {(
                [
                  { id: 'today', label: 'Hoje' },
                  { id: 'yesterday', label: 'Ontem' },
                  { id: '7d', label: '7 dias' },
                  { id: '30d', label: '30 dias' },
                ] as Array<{ id: DatePreset; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => applyPreset(item.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                    preset === item.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}

              <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setPreset('custom');
                    setStartDate(e.target.value);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-200 focus:outline-none"
                />
                <span className="text-slate-600 text-xs">até</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setPreset('custom');
                    setEndDate(e.target.value);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-200 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={sectorFilter}
                onChange={(e) => setSectorFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-200 focus:outline-none"
              >
                <option value="">Todos os Setores</option>
                {sectors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={fetchDashboard}
                disabled={loading}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
                title="Atualizar histórico"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>

              <button
                type="button"
                disabled={filteredTickets.length === 0}
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-bold transition-colors"
              >
                <Download className="w-4 h-4" />
                Exportar CSV
              </button>
            </div>
          </div>

          {/* Gráfico de Horários + Produtividade Guichês/Atendentes */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-slate-900/80 border border-slate-800 rounded-3xl p-6 flex flex-col justify-between space-y-4">
              <h3 className="text-sm font-extrabold text-white">Movimento por Horário</h3>
              <div className="h-44 flex items-end gap-1.5 pt-4 pb-1 border-b border-slate-800">
                {(data?.byHour || []).map((h) => {
                  const heightPct = h.count > 0 ? Math.max(8, (h.count / maxHourCount) * 100) : 3;
                  return (
                    <div
                      key={h.hour}
                      className="flex-1 h-full flex flex-col items-center justify-end gap-1"
                    >
                      <span className="text-[10px] font-mono font-bold text-slate-300">
                        {h.count > 0 ? h.count : ''}
                      </span>
                      <div
                        className={`w-full rounded-t ${
                          h.count > 0 ? 'bg-blue-500' : 'bg-slate-800/50'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                      <span className="text-[10px] text-slate-400">{h.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-6 bg-slate-900/80 border border-slate-800 rounded-3xl p-6 space-y-3">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-extrabold text-white">
                  Concluídos e TMA por Guichê ({summary?.completedCount ?? 0} total)
                </h3>
              </div>

              {data?.byDesk.length ? (
                <div className="divide-y divide-slate-800/80 max-h-44 overflow-y-auto pr-1">
                  {data.byDesk.map((desk) => (
                    <div
                      key={desk.deskName}
                      className="py-2.5 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-bold text-white">{desk.deskName}</span>
                        <span className="text-slate-400 ml-2">
                          TMA: {formatDuration(desk.avgServiceSeconds)}
                        </span>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 font-extrabold">
                        {desk.completed} concluídos
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 py-10 text-center">
                  Nenhum atendimento finalizado nos guichês no período selecionado.
                </p>
              )}
            </div>
          </div>

          {/* Tabela Histórica Detalhada */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-3xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-extrabold text-white">
                  Registro de Atendimentos ({filteredTickets.length})
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar cliente, CPF, ID ERP, guichê..."
                    className="pl-9 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:border-blue-500 focus:outline-none w-64"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-200 focus:outline-none"
                >
                  <option value="all">Todos os Status</option>
                  <option value="waiting">Aguardando</option>
                  <option value="called">Chamando</option>
                  <option value="in_service">Em Atendimento</option>
                  <option value="completed">Concluído</option>
                  <option value="no_show">Ausente</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-3">Horário</th>
                    <th className="py-3 px-3">Cliente</th>
                    <th className="py-3 px-3">Cadastro</th>
                    <th className="py-3 px-3">Setor</th>
                    <th className="py-3 px-3">Guichê / Atendente</th>
                    <th className="py-3 px-3">Espera</th>
                    <th className="py-3 px-3">Duração</th>
                    <th className="py-3 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredTickets.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-500 text-sm">
                        Nenhum atendimento encontrado.
                      </td>
                    </tr>
                  ) : (
                    filteredTickets.map((t) => {
                      const waitSec = getTicketWaitSec(t);
                      const srvSec = getTicketServiceSec(t);
                      const st = STATUS_META[t.status] || STATUS_META.waiting;

                      return (
                        <tr key={t.id} className="hover:bg-slate-800/30 transition-colors">
                          <td className="py-3 px-3 font-mono text-slate-300 whitespace-nowrap">
                            {new Date(t.createdAt).toLocaleString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-1.5">
                              {t.priority === 'preferential' && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-[10px]">
                                  PREF
                                </span>
                              )}
                              <span className="font-bold text-white">{t.customerName}</span>
                            </div>
                            {t.cpf && (
                              <span className="text-[11px] font-mono text-slate-400">
                                {formatCpf(t.cpf)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {t.erpId ? (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono font-bold">
                                ID IXC: {t.erpId}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 font-bold">
                                Sem Cadastro
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-md font-bold border ${
                                getSectorStyle(t.sectorColor).badge
                              }`}
                            >
                              {t.sectorName}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-200 whitespace-nowrap">
                            {t.deskName ? (
                              <div>
                                <span className="font-bold">{t.deskName}</span>
                                {t.attendantName && (
                                  <span className="text-slate-400"> • {t.attendantName}</span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-300 whitespace-nowrap">
                            {waitSec > 0 ? formatDuration(waitSec) : '—'}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-300 whitespace-nowrap">
                            {srvSec > 0 ? formatDuration(srvSec) : '—'}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${st.badge}`}
                            >
                              {st.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
        {/* GUICHÊS E ATENDENTES CONECTADOS (ONLINE / OFFLINE) */}
        <section className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 max-w-2xl">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-extrabold text-white">Guichês e Atendentes</h2>
            </div>
            <span className="text-[11px] text-slate-400">
              <strong className="text-emerald-400">
                {(snapshot?.presence || []).filter((p) => p.online).length}
              </strong>{' '}
              online / {(snapshot?.presence || []).length}
            </span>
          </div>
          <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400 uppercase tracking-wider sticky top-0">
                <tr>
                  <th className="py-2 px-3">Guichê</th>
                  <th className="py-2 px-3">Atendente</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(snapshot?.presence || []).map((p) => (
                  <tr key={p.deskId}>
                    <td className="py-2 px-3 font-bold text-white whitespace-nowrap">{p.deskName}</td>
                    <td className={`py-2 px-3 ${p.online ? 'text-slate-200' : 'text-slate-500'}`}>
                      {p.attendantName || '—'}
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-bold border ${
                          p.online
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            p.online ? 'bg-emerald-400' : 'bg-slate-500'
                          }`}
                        />
                        {p.online ? 'Online' : 'Offline'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {showAdminModal && <AdminModal onClose={() => setShowAdminModal(false)} />}
    </div>
  );
}
