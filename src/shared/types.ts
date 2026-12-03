export type TicketStatus =
  | 'waiting'
  | 'called'
  | 'in_service'
  | 'completed'
  | 'no_show'
  | 'cancelled';

export type TicketPriority = 'normal' | 'preferential';

export type SectorColor = 'blue' | 'emerald' | 'amber' | 'purple' | 'rose' | 'cyan';

export interface Sector {
  id: string;
  name: string;
  description: string;
  color: SectorColor;
  active: boolean;
  sortOrder: number;
}

export interface Desk {
  id: string;
  name: string;
  defaultSectors: string[];
  active: boolean;
  sortOrder: number;
}

export interface ErpCustomer {
  erpId: string;
  cpf: string;
  fullName: string;
  createdAt: string;
  updatedAt: string;
}

export interface CpfLookupResponse {
  valid: boolean;
  cpf: string;
  found: boolean;
  source?: 'erp_api' | 'local_db';
  customer: {
    erpId: string;
    cpf: string;
    fullName: string;
  } | null;
}

export interface QueueTicket {
  id: number;
  cpf: string | null;
  erpId: string | null;
  isNewCustomer: boolean;
  customerName: string;
  sectorId: string;
  sectorName: string;
  sectorColor: SectorColor;
  priority: TicketPriority;
  status: TicketStatus;
  deskId: string | null;
  deskName: string | null;
  attendantName: string | null;
  callCount: number;
  createdAt: string;
  calledAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface TvMediaItem {
  id: number;
  title: string;
  type: 'image' | 'video';
  url: string;
  durationSeconds: number;
  active: boolean;
}

export interface StoreSettings {
  storeName: string;
  strictCpfValidation: boolean;
  tvTickerMessage: string;
  erpApiUrl: string;
  logoUrl: string;
}

export interface TodayStats {
  waitingCount: number;
  inProgressCount: number;
  completedCount: number;
  noShowCount: number;
  avgWaitSeconds: number;
}

export interface DeskPresence {
  deskId: string;
  deskName: string;
  attendantName: string;
  online: boolean;
}

export interface SystemSnapshot {
  presence?: DeskPresence[];
  waiting: QueueTicket[];
  activeCalls: QueueTicket[];
  recentCalls: QueueTicket[];
  sectors: Sector[];
  desks: Desk[];
  media: TvMediaItem[];
  settings: StoreSettings;
  statsToday: TodayStats;
  serverTime: string;
}

export interface CallAnnouncement {
  ticket: QueueTicket;
  isRecall: boolean;
  announcedAt: string;
}

export interface NetworkInfo {
  port: number;
  addresses: string[];
}

export interface DashboardSectorStat {
  sectorId: string;
  sectorName: string;
  sectorColor: SectorColor;
  total: number;
  completed: number;
  waiting: number;
  noShow: number;
  avgWaitSeconds: number;
  avgServiceSeconds: number;
}

export interface DashboardDeskStat {
  deskName: string;
  completed: number;
  inProgress: number;
  noShow: number;
  avgServiceSeconds: number;
}

export interface DashboardAttendantStat {
  attendantName: string;
  completed: number;
  avgServiceSeconds: number;
}

export interface DashboardHourStat {
  hour: number;
  label: string;
  count: number;
}

export interface DashboardData {
  range: {
    startDate: string;
    endDate: string;
  };
  summary: {
    totalTickets: number;
    waitingNow: number;
    inServiceNow: number;
    completedCount: number;
    noShowCount: number;
    cancelledCount: number;
    preferentialCount: number;
    normalCount: number;
    erpCustomerCount: number;
    newCustomerCount: number;
    avgWaitSeconds: number;
    maxWaitNowSeconds: number;
    avgServiceSeconds: number;
  };
  bySector: DashboardSectorStat[];
  byDesk: DashboardDeskStat[];
  byAttendant: DashboardAttendantStat[];
  byHour: DashboardHourStat[];
  tickets: QueueTicket[];
}
