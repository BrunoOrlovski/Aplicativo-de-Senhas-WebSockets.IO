import { useCallback, useEffect, useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Smartphone,
  Tv,
  Volume2,
  VolumeX,
  Wifi,
  Zap,
} from 'lucide-react';
import { useFullscreen, useRealtimeQueue, useWakeLock } from '../lib/socket';
import { announceCall, unlockAudio } from '../lib/audio';
import { BrandLogo } from '../components/BrandLogo';
import type { CallAnnouncement, QueueTicket } from '../shared/types';

function extractGuicheNumber(deskName: string | null): string {
  if (!deskName) return '--';
  const cleaned = deskName.replace(/^guich[eê]\s*/i, '').trim();
  return cleaned || deskName;
}

function shortenNameForHistory(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 2) return fullName;
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

export function TvPage() {
  useWakeLock(true);

  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [flashActive, setFlashActive] = useState(false);
  const [lastAnnounced, setLastAnnounced] = useState<CallAnnouncement | null>(null);
  const [mediaIndex, setMediaIndex] = useState(0);
  const { isFullscreen, toggleFullscreen, enterFullscreen } = useFullscreen();

  const handleTicketCalled = useCallback(
    (announcement: CallAnnouncement) => {
      setLastAnnounced(announcement);
      setFlashActive(true);
      setTimeout(() => setFlashActive(false), 4500);

      if (audioUnlocked) {
        announceCall({
          customerName: announcement.ticket.customerName,
          deskName: announcement.ticket.deskName || 'Atendimento',
          priority: announcement.ticket.priority,
          isRecall: announcement.isRecall,
          voiceEnabled,
        });
      }
    },
    [audioUnlocked, voiceEnabled]
  );

  const { snapshot } = useRealtimeQueue(handleTicketCalled);

  const mediaList = snapshot?.media || [];
  const activeMedia = mediaList.length > 0 ? mediaList[mediaIndex % mediaList.length] : null;

  // Rotação automática apenas para slides de IMAGEM (vídeos avançam ao terminar em onEnded)
  useEffect(() => {
    if (mediaList.length <= 1) return;
    if (!activeMedia || activeMedia.type === 'video') return;
    const durationMs = (activeMedia.durationSeconds || 12) * 1000;
    const timer = setTimeout(() => {
      setMediaIndex((prev) => (prev + 1) % mediaList.length);
    }, durationMs);
    return () => clearTimeout(timer);
  }, [mediaList.length, mediaIndex, activeMedia]);

  const handleActivateTvAudio = async () => {
    const ok = await unlockAudio();
    if (ok) {
      setAudioUnlocked(true);
    }
    await enterFullscreen();
  };

  const currentCall: QueueTicket | null =
    lastAnnounced?.ticket &&
    snapshot?.recentCalls.some((t) => t.id === lastAnnounced.ticket.id)
      ? snapshot.recentCalls.find((t) => t.id === lastAnnounced.ticket.id) ||
        lastAnnounced.ticket
      : snapshot?.activeCalls[0] || snapshot?.recentCalls[0] || null;

  const historyCalls = (snapshot?.recentCalls || []).slice(0, 5);

  const nameLen = currentCall?.customerName.length || 0;
  const bottomNameSize =
    nameLen > 32
      ? 'text-xl sm:text-2xl xl:text-3xl'
      : nameLen > 22
        ? 'text-2xl sm:text-3xl xl:text-4xl'
        : 'text-2xl sm:text-4xl xl:text-5xl';

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-slate-200 select-none">
      {/* Faixa de ativação de áudio na 1ª vez que abre o navegador na TV */}
      {!audioUnlocked && (
        <button
          type="button"
          onClick={handleActivateTvAudio}
          className="w-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold py-2 px-4 text-center text-sm sm:text-base flex items-center justify-center gap-2 shrink-0 cursor-pointer z-30"
        >
          <Volume2 className="w-5 h-5 animate-bounce" />
          Clique uma vez aqui na TV para ativar o Som de Chamada, Voz e Tela Cheia
        </button>
      )}

      {/* GRADE 2x2 IDÊNTICA AO LAYOUT DA TV DA LOJA (Foto 3) */}
      <div className="flex-1 min-h-0 grid grid-cols-[1fr_27%] grid-rows-[1fr_19%]">
        {/* ZONA 1 (SUPERIOR ESQUERDA ~73% x 81%): PAINEL DE MÍDIA / PROPAGANDAS */}
        <section className="relative w-full h-full overflow-hidden bg-gradient-to-br from-[#d92332] via-[#c81d2b] to-[#9e111d] text-white">
          {activeMedia ? (
            activeMedia.type === 'video' ? (
              <video
                key={`${activeMedia.id}-${mediaIndex}`}
                src={activeMedia.url}
                autoPlay
                muted
                preload="auto"
                loop={mediaList.length === 1}
                playsInline
                onEnded={() => {
                  if (mediaList.length > 1) {
                    setMediaIndex((prev) => (prev + 1) % mediaList.length);
                  }
                }}
                onError={() => {
                  if (mediaList.length > 1) {
                    setMediaIndex((prev) => (prev + 1) % mediaList.length);
                  }
                }}
                className="w-full h-full object-fill bg-black"
              />
            ) : (
              <img
                key={activeMedia.url}
                src={activeMedia.url}
                alt={activeMedia.title}
                className="w-full h-full object-cover"
              />
            )
          ) : (
            /* Arte institucional padrão caso não haja imagem/vídeo enviado */
            <div className="w-full h-full flex flex-col justify-center px-10 xl:px-16 py-8 relative overflow-hidden">
              <div className="absolute -top-24 -left-16 text-[24rem] font-black text-white/5 leading-none pointer-events-none">
                A
              </div>
              <div className="absolute -bottom-28 -right-12 w-96 h-96 rounded-full bg-white/5 pointer-events-none" />

              <div className="relative z-10 max-w-4xl mx-auto w-full space-y-8">
                <div className="text-center space-y-1">
                  <p className="text-xl sm:text-2xl xl:text-4xl font-extrabold uppercase tracking-wide text-white/95">
                    CONECTANDO VOCÊ AO QUE MAIS IMPORTA
                  </p>
                  <p className="text-sm sm:text-lg text-white/80 font-medium">
                    Conheça nossos planos e benefícios exclusivos na loja
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-6 xl:gap-10 pt-2">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 xl:w-20 xl:h-20 rounded-full bg-white text-[#d92332] flex items-center justify-center shrink-0 shadow-lg">
                      <Wifi className="w-9 h-9 xl:w-11 xl:h-11" />
                    </div>
                    <div>
                      <h3 className="text-lg xl:text-2xl font-extrabold text-white">
                        Internet Fibra
                      </h3>
                      <p className="text-xs xl:text-sm text-white/85 leading-snug">
                        Conexão ultrarrápida e estável para sua casa e empresa
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 xl:w-20 xl:h-20 rounded-full bg-white text-[#1868c7] flex items-center justify-center shrink-0 shadow-lg">
                      <Smartphone className="w-9 h-9 xl:w-11 xl:h-11" />
                    </div>
                    <div>
                      <h3 className="text-lg xl:text-2xl font-extrabold text-white">
                        Internet Móvel 5G
                      </h3>
                      <p className="text-xs xl:text-sm text-white/85 leading-snug">
                        Cobertura e velocidade para navegar onde você estiver
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 xl:w-20 xl:h-20 rounded-full bg-white text-[#1868c7] flex items-center justify-center shrink-0 shadow-lg">
                      <Tv className="w-9 h-9 xl:w-11 xl:h-11" />
                    </div>
                    <div>
                      <h3 className="text-lg xl:text-2xl font-extrabold text-white">
                        Streaming & TV
                      </h3>
                      <p className="text-xs xl:text-sm text-white/85 leading-snug">
                        Filmes, séries e canais ao vivo inclusos no seu combo
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 xl:w-20 xl:h-20 rounded-full bg-white text-emerald-600 flex items-center justify-center shrink-0 shadow-lg">
                      <Zap className="w-9 h-9 xl:w-11 xl:h-11" />
                    </div>
                    <div>
                      <h3 className="text-lg xl:text-2xl font-extrabold text-white">
                        Suporte Próximo
                      </h3>
                      <p className="text-xs xl:text-sm text-white/85 leading-snug">
                        Atendimento ágil presencial e digital sempre que precisar
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* ZONA 2 (SUPERIOR DIREITA ~27% x 81%): ÚLTIMAS CHAMADAS */}
        <aside className="bg-gradient-to-b from-[#9aa3ad] to-[#8c96a0] text-white px-5 xl:px-7 py-6 flex flex-col border-l border-white/30">
          <div className="text-center pb-3 border-b border-white/45">
            <h2 className="text-xl sm:text-2xl xl:text-3xl font-extrabold uppercase leading-tight tracking-wide drop-shadow-sm">
              ÚLTIMAS
              <br />
              CHAMADAS
            </h2>
          </div>

          <div className="grid grid-cols-[1fr_auto] gap-2 pt-4 pb-2 text-xs sm:text-sm xl:text-base font-extrabold uppercase tracking-wider text-white/95">
            <span>CLIENTE</span>
            <span className="text-right">GUICHÊ</span>
          </div>

          <div className="flex-1 flex flex-col justify-start divide-y divide-white/30">
            {historyCalls.length === 0 ? (
              <div className="py-10 text-center text-white/75 text-sm font-medium">
                Aguardando chamadas...
              </div>
            ) : (
              historyCalls.map((ticket) => (
                <div
                  key={`${ticket.id}-${ticket.calledAt}`}
                  className="py-3 xl:py-3.5 grid grid-cols-[1fr_auto] items-center gap-3"
                >
                  <span
                    className="text-base sm:text-lg xl:text-2xl font-bold text-white truncate drop-shadow-sm"
                    title={ticket.customerName}
                  >
                    {shortenNameForHistory(ticket.customerName)}
                  </span>
                  <span className="text-lg sm:text-xl xl:text-2xl font-extrabold text-white text-right tabular-nums drop-shadow-sm min-w-[2.5rem]">
                    {extractGuicheNumber(ticket.deskName)}
                  </span>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* ZONA 3 (INFERIOR ESQUERDA ~73% x 19%): BARRA DE CHAMADA ATUAL */}
        <section
          className={`px-6 sm:px-10 xl:px-12 flex items-center justify-between gap-6 border-t border-white/60 transition-colors duration-300 ${
            flashActive
              ? 'bg-[#1e5130] text-white'
              : 'bg-gradient-to-r from-[#b4bfcb] to-[#c4cdd7] text-white'
          }`}
        >
          {currentCall ? (
            <>
              <div className="min-w-0 flex-1 flex items-baseline gap-3 sm:gap-4">
                <span className="text-lg sm:text-2xl xl:text-3xl font-extrabold uppercase tracking-wide text-white/95 drop-shadow shrink-0">
                  {currentCall.priority === 'preferential' ? 'PREF:' : 'CLIENTE:'}
                </span>
                <span
                  className={`${bottomNameSize} font-black uppercase tracking-tight text-white drop-shadow truncate`}
                >
                  {currentCall.customerName}
                </span>
              </div>

              <div className="shrink-0 flex items-baseline gap-2.5 sm:gap-3 pl-4">
                <span className="text-lg sm:text-2xl xl:text-3xl font-extrabold uppercase tracking-wide text-white/95 drop-shadow">
                  GUICHÊ:
                </span>
                <span className="text-3xl sm:text-5xl xl:text-6xl font-black text-white tabular-nums drop-shadow">
                  {extractGuicheNumber(currentCall.deskName)}
                </span>
              </div>
            </>
          ) : (
            <div className="w-full flex items-center justify-between text-white/90">
              <span className="text-xl sm:text-2xl xl:text-3xl font-extrabold uppercase tracking-wide drop-shadow-sm">
                AGUARDANDO PRÓXIMA CHAMADA
              </span>
              <span className="text-lg sm:text-2xl font-extrabold uppercase drop-shadow-sm">
                GUICHÊ: --
              </span>
            </div>
          )}
        </section>

        {/* ZONA 4 (INFERIOR DIREITA ~27% x 19%): CAIXA BRANCA DO LOGOTIPO */}
        <section className="bg-white border-t border-l border-slate-200 px-4 flex items-center justify-center relative group">
          <BrandLogo
            logoUrl={snapshot?.settings.logoUrl}
            storeName={snapshot?.settings.storeName}
            size="lg"
          />

          {/* Controles de Som e Tela Cheia (sempre visíveis fora de tela cheia) */}
          <div
            className={`absolute top-2 right-2 flex items-center gap-1.5 transition-opacity ${
              isFullscreen ? 'opacity-45 hover:opacity-100' : 'opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                if (!audioUnlocked) handleActivateTvAudio();
                else setVoiceEnabled((v) => !v);
              }}
              className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 shadow-sm"
              title="Alternar som/voz"
            >
              {audioUnlocked && voiceEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <VolumeX className="w-4 h-4 text-rose-600" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 shadow-sm cursor-pointer"
              title={isFullscreen ? 'Sair da Tela Cheia' : 'Ativar Tela Cheia'}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
