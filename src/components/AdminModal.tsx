import { useEffect, useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Layers,
  Monitor,
  Plus,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  Desk,
  Sector,
  SectorColor,
  StoreSettings,
  TvMediaItem,
} from '../shared/types';

interface AdminModalProps {
  onClose: () => void;
}

const COLORS: Array<{ id: SectorColor; label: string }> = [
  { id: 'emerald', label: 'Verde (Destaque Totem)' },
  { id: 'blue', label: 'Azul (Padrão Totem)' },
  { id: 'cyan', label: 'Ciano' },
  { id: 'amber', label: 'Âmbar' },
  { id: 'purple', label: 'Roxo' },
  { id: 'rose', label: 'Rosa' },
];

export function AdminModal({ onClose }: AdminModalProps) {
  const [tab, setTab] = useState<'tv_media' | 'sectors' | 'desks' | 'settings'>('tv_media');

  const [media, setMedia] = useState<TvMediaItem[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaDuration, setMediaDuration] = useState(12);

  const [sectors, setSectors] = useState<Sector[]>([]);
  const [newSectorName, setNewSectorName] = useState('');
  const [newSectorDesc, setNewSectorDesc] = useState('');
  const [newSectorColor, setNewSectorColor] = useState<SectorColor>('blue');

  const [desks, setDesks] = useState<Desk[]>([]);
  const [newDeskName, setNewDeskName] = useState('');

  const [settings, setSettings] = useState<StoreSettings>({
    storeName: 'Central de Atendimento',
    strictCpfValidation: true,
    tvTickerMessage: '',
    erpApiUrl: '',
    logoUrl: '',
  });
  const [savedFeedback, setSavedFeedback] = useState(false);

  const loadConfig = async () => {
    const res = await fetch('/api/admin/config');
    if (res.ok) {
      const data = await res.json();
      setSectors(data.sectors || []);
      setDesks(data.desks || []);
      setMedia(data.media || []);
      if (data.settings) setSettings(data.settings);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const handleUploadMediaFile = async (file: File, asLogo = false) => {
    setUploadingMedia(true);
    try {
      const query = new URLSearchParams({
        filename: file.name,
        title: file.name,
        duration: String(mediaDuration || 12),
        ...(asLogo ? { asLogo: '1' } : {}),
      });
      const res = await fetch(`/api/admin/media/upload?${query.toString()}`, {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
        },
        body: file,
      });
      if (res.ok) {
        const data = await res.json();
        if (asLogo && data.settings) {
          setSettings(data.settings);
        } else if (data.media) {
          setMedia(data.media);
        }
      }
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleDeleteMedia = async (id: number) => {
    const res = await fetch(`/api/admin/media/${id}`, { method: 'DELETE' });
    if (res.ok) {
      const data = await res.json();
      setMedia(data.media);
    }
  };

  const handleAddSector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSectorName.trim()) return;
    const res = await fetch('/api/admin/sectors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newSectorName,
        description: newSectorDesc,
        color: newSectorColor,
        active: true,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setSectors(data.sectors);
      setNewSectorName('');
      setNewSectorDesc('');
    }
  };

  const handleToggleSector = async (sector: Sector) => {
    const res = await fetch('/api/admin/sectors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...sector,
        active: !sector.active,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setSectors(data.sectors);
    }
  };

  const handleAddDesk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeskName.trim()) return;
    const res = await fetch('/api/admin/desks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newDeskName,
        defaultSectors: [],
        active: true,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setDesks(data.desks);
      setNewDeskName('');
    }
  };

  const handleToggleDesk = async (desk: Desk) => {
    const res = await fetch('/api/admin/desks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...desk,
        active: !desk.active,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setDesks(data.desks);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    });
    if (res.ok) {
      setSavedFeedback(true);
      setTimeout(() => setSavedFeedback(false), 2000);
    }
  };

  const handleClearQueue = async () => {
    if (!window.confirm('Deseja encerrar/limpar todas as senhas aguardando na fila agora?')) {
      return;
    }
    await fetch('/api/queue/clear', { method: 'POST' });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Topo fixo (shrink-0 impede compressão) */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between shrink-0">
          <h2 className="text-lg font-bold text-white">Configurações da Loja e Mídia da TV</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Barra de Abas sempre visível (shrink-0 + flex-wrap) */}
        <div className="px-6 py-3 bg-slate-950/60 border-b border-slate-800 flex flex-wrap gap-2 shrink-0">
          {[
            { id: 'tv_media', label: 'Propagandas TV & Logo', icon: ImageIcon },
            { id: 'sectors', label: 'Setores Totem', icon: Layers },
            { id: 'desks', label: 'Guichês', icon: Monitor },
            { id: 'settings', label: 'Opções Gerais', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
                  active
                    ? 'bg-blue-600 text-white shadow'
                    : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Conteúdo rolável isolado (min-h-0 evita empurrar abas) */}
        <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-5">
          {tab === 'tv_media' && (
            <div className="space-y-6">
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Banners e Vídeos Promocionais da TV
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Envie imagens (JPG, PNG, WEBP) ou vídeos (MP4) para rodar intercalados em loop
                    na área principal da TV.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-slate-400">Tempo por imagem (seg):</label>
                    <input
                      type="number"
                      min={4}
                      max={120}
                      value={mediaDuration}
                      onChange={(e) => setMediaDuration(Number(e.target.value))}
                      className="w-20 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
                    />
                  </div>

                  <label className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    {uploadingMedia ? 'Enviando...' : 'Enviar Imagem ou Vídeo'}
                    <input
                      type="file"
                      accept="image/*,video/mp4,video/webm"
                      disabled={uploadingMedia}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadMediaFile(f, false);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {media.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    {media.map((item) => (
                      <div
                        key={item.id}
                        className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {item.type === 'video' ? (
                            <div className="w-14 h-10 rounded bg-slate-800 flex items-center justify-center text-[10px] font-bold text-blue-300 shrink-0">
                              VÍDEO
                            </div>
                          ) : (
                            <img
                              src={item.url}
                              alt={item.title}
                              className="w-14 h-10 rounded object-cover shrink-0 bg-slate-800"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{item.title}</p>
                            <p className="text-[11px] text-slate-400">
                              {item.type === 'video' ? 'Vídeo em loop' : `${item.durationSeconds}s`}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteMedia(item.id)}
                          className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 shrink-0"
                          title="Remover da TV"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 pt-1">
                    Nenhuma mídia enviada — exibindo arte institucional padrão na TV.
                  </p>
                )}
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">Logotipo Personalizado (Totem e TV)</h3>
                <p className="text-xs text-slate-400">
                  Envie o logotipo em PNG ou SVG para exibir no Totem, na TV e nos cabeçalhos:
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    Enviar Arquivo de Logo
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingMedia}
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadMediaFile(f, true);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  {settings.logoUrl && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await fetch('/api/admin/settings', {
                          method: 'PUT',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ logoUrl: '' }),
                        });
                        if (res.ok) {
                          const data = await res.json();
                          setSettings(data.settings);
                        }
                      }}
                      className="px-3 py-2 rounded-xl bg-rose-500/15 text-rose-300 text-xs font-semibold"
                    >
                      Restaurar Logo Padrão
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'sectors' && (
            <div className="space-y-6">
              <form
                onSubmit={handleAddSector}
                className="bg-slate-950 border border-slate-800 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
              >
                <div className="sm:col-span-4">
                  <label className="block text-xs text-slate-400 mb-1">Nome do Setor</label>
                  <input
                    type="text"
                    value={newSectorName}
                    onChange={(e) => setNewSectorName(e.target.value)}
                    placeholder="Ex: Segunda Via"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-xs text-slate-400 mb-1">Descrição Interna</label>
                  <input
                    type="text"
                    value={newSectorDesc}
                    onChange={(e) => setNewSectorDesc(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-4 flex gap-2">
                  <select
                    value={newSectorColor}
                    onChange={(e) => setNewSectorColor(e.target.value as SectorColor)}
                    className="px-2.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
                  >
                    {COLORS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="flex-1 px-3 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-4 h-4" /> Criar
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {sectors.map((s) => (
                  <div
                    key={s.id}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-3 h-3 rounded-full ${
                          s.color === 'emerald' ? 'bg-[#1e5130]' : 'bg-[#1868c7]'
                        }`}
                      />
                      <div>
                        <p className="font-bold text-white">{s.name}</p>
                        {s.description && <p className="text-xs text-slate-400">{s.description}</p>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleSector(s)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
                        s.active
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {s.active ? 'Ativo no Totem' : 'Desativado'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'desks' && (
            <div className="space-y-6">
              <form
                onSubmit={handleAddDesk}
                className="bg-slate-950 border border-slate-800 rounded-2xl p-4 flex gap-3 items-end"
              >
                <div className="flex-1">
                  <label className="block text-xs text-slate-400 mb-1">Novo Guichê</label>
                  <input
                    type="text"
                    value={newDeskName}
                    onChange={(e) => setNewDeskName(e.target.value)}
                    placeholder="Ex: Guichê 13"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> Adicionar
                </button>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {desks.map((d) => (
                  <div
                    key={d.id}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex items-center justify-between"
                  >
                    <span className="font-bold text-white">{d.name}</span>
                    <button
                      type="button"
                      onClick={() => handleToggleDesk(d)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                        d.active
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {d.active ? 'Ativo' : 'Oculto'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'settings' && (
            <div className="space-y-6">
              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Nome da Loja
                  </label>
                  <input
                    type="text"
                    value={settings.storeName}
                    onChange={(e) => setSettings({ ...settings, storeName: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    URL de Consulta da API do ERP (opcional)
                  </label>
                  <input
                    type="text"
                    value={settings.erpApiUrl}
                    onChange={(e) => setSettings({ ...settings, erpApiUrl: e.target.value })}
                    placeholder="Ex: https://erp.suaempresa.local/api/clientes/{cpf}"
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <label className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-xl p-4 cursor-pointer">
                  <div>
                    <p className="font-semibold text-white text-sm">
                      Validar dígitos verificadores do CPF matematicamente
                    </p>
                    <p className="text-xs text-slate-400">
                      Desative apenas caso deseje testar com números de CPF fictícios.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.strictCpfValidation}
                    onChange={(e) =>
                      setSettings({ ...settings, strictCpfValidation: e.target.checked })
                    }
                    className="w-5 h-5 accent-blue-500"
                  />
                </label>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={handleClearQueue}
                    className="px-4 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-sm font-semibold inline-flex items-center gap-2"
                  >
                    <Trash2 className="w-4 h-4" /> Limpar Fila do Dia
                  </button>

                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold inline-flex items-center gap-2"
                  >
                    {savedFeedback ? (
                      <>
                        <Check className="w-4 h-4" /> Salvo com Sucesso!
                      </>
                    ) : (
                      'Salvar Alterações'
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
