import { useCallback, useEffect, useState } from 'react';
import {
  Accessibility,
  ArrowLeft,
  CheckCircle2,
  Delete,
  Maximize2,
  Minimize2,
  Tv,
} from 'lucide-react';
import { useFullscreen, useRealtimeQueue, useWakeLock } from '../lib/socket';
import { playTapBeep } from '../lib/audio';
import { cleanCpf, formatCpf, normalizeFullName } from '../shared/cpf';
import { BrandLogo } from '../components/BrandLogo';
import type { CpfLookupResponse, QueueTicket, TicketPriority } from '../shared/types';

type TotemStep =
  | 'cpf'
  | 'not_found'
  | 'unregistered_name'
  | 'priority'
  | 'choose_sector'
  | 'done';

const KEYBOARD_ROW_1 = ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'];
const KEYBOARD_ROW_2 = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ç'];
const KEYBOARD_ROW_3 = ['Z', 'X', 'C', 'V', 'B', 'N', 'M'];

export function TotemPage() {
  const { snapshot } = useRealtimeQueue();
  useWakeLock(true);

  const [step, setStep] = useState<TotemStep>('cpf');
  const [cpfDigits, setCpfDigits] = useState('');
  const [erpId, setErpId] = useState<string | null>(null);
  const [isNewCustomer, setIsNewCustomer] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('normal');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [createdTicket, setCreatedTicket] = useState<{
    ticket: QueueTicket;
    position: number;
    alreadyWaiting: boolean;
  } | null>(null);
  const [countdown, setCountdown] = useState(8);
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  const resetTotem = useCallback(() => {
    setStep('cpf');
    setCpfDigits('');
    setErpId(null);
    setIsNewCustomer(false);
    setCustomerName('');
    setPriority('normal');
    setLoading(false);
    setErrorMsg('');
    setCreatedTicket(null);
    setCountdown(8);
  }, []);

  // Reset automático por inatividade caso alguém abandone o totem no meio
  useEffect(() => {
    if (step === 'cpf' && cpfDigits.length === 0) return;
    if (step === 'done') return;
    const timer = setTimeout(() => {
      resetTotem();
    }, 45000);
    return () => clearTimeout(timer);
  }, [step, cpfDigits, customerName, priority, resetTotem]);

  // Contagem regressiva na tela de confirmação
  useEffect(() => {
    if (step !== 'done') return;
    setCountdown(8);
    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          resetTotem();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [step, resetTotem]);

  // 1º PASSO: Validar CPF no backend e buscar Nome + ID ERP
  const validateAndLookupCpf = useCallback(async (digits: string) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/customers/validate-cpf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpf: digits }),
      });
      const data = (await res.json()) as CpfLookupResponse & { error?: string };

      if (!res.ok || !data.valid) {
        setErrorMsg(data.error || 'CPF inválido. Confira os números.');
        setLoading(false);
        return;
      }

      if (data.found && data.customer) {
        setCustomerName(data.customer.fullName);
        setErpId(data.customer.erpId);
        setIsNewCustomer(false);
        // Vai para o 2º passo: escolher Normal ou Preferencial
        setStep('priority');
      } else {
        setErpId(null);
        setIsNewCustomer(true);
        setCustomerName('');
        setStep('not_found');
      }
    } catch {
      setErrorMsg('Falha de comunicação com o servidor.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleDigitPress = useCallback(
    (digit: string) => {
      if (loading || step !== 'cpf') return;
      playTapBeep();
      setErrorMsg('');
      setCpfDigits((prev) => {
        if (prev.length >= 11) return prev;
        const next = prev + digit;
        if (next.length === 11) {
          validateAndLookupCpf(next);
        }
        return next;
      });
    },
    [loading, step, validateAndLookupCpf]
  );

  const handleCpfBackspace = useCallback(() => {
    if (loading || step !== 'cpf') return;
    playTapBeep();
    setErrorMsg('');
    setCpfDigits((prev) => prev.slice(0, -1));
  }, [loading, step]);

  const handleCpfClear = useCallback(() => {
    if (loading || step !== 'cpf') return;
    playTapBeep();
    setErrorMsg('');
    setCpfDigits('');
  }, [loading, step]);

  // Suporte a teclado numérico físico na etapa de CPF
  useEffect(() => {
    if (step !== 'cpf') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        handleDigitPress(e.key);
      } else if (e.key === 'Backspace') {
        handleCpfBackspace();
      } else if (e.key === 'Escape') {
        handleCpfClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step, handleDigitPress, handleCpfBackspace, handleCpfClear]);

  const startUnregisteredFlow = (keepTypedCpf: boolean) => {
    playTapBeep();
    setErrorMsg('');
    if (!keepTypedCpf) {
      setCpfDigits('');
    }
    setErpId(null);
    setIsNewCustomer(true);
    setCustomerName('');
    setStep('unregistered_name');
  };

  // Funções do Teclado Virtual Alfabético integrado na tela de Nome
  const handleNameKeyPress = useCallback((char: string) => {
    playTapBeep();
    setErrorMsg('');
    setCustomerName((prev) => {
      if (prev.length >= 42) return prev;
      if (char === ' ' && (prev.length === 0 || prev.endsWith(' '))) return prev;
      return prev + char;
    });
  }, []);

  const handleNameBackspace = useCallback(() => {
    playTapBeep();
    setErrorMsg('');
    setCustomerName((prev) => prev.slice(0, -1));
  }, []);

  const handleNameClear = useCallback(() => {
    playTapBeep();
    setErrorMsg('');
    setCustomerName('');
  }, []);

  const handleConfirmUnregisteredName = useCallback(() => {
    playTapBeep();
    const normalized = normalizeFullName(customerName);
    if (normalized.length < 3) {
      setErrorMsg('Digite pelo menos seu primeiro nome.');
      return;
    }
    setErrorMsg('');
    setCustomerName(normalized);
    // Avança para o 2º passo: escolher Convencional (Normal) ou Preferencial
    setStep('priority');
  }, [customerName]);

  // Permite também teclado físico caso testado no computador
  useEffect(() => {
    if (step !== 'unregistered_name') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleNameBackspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleConfirmUnregisteredName();
      } else if (e.key === ' ') {
        e.preventDefault();
        handleNameKeyPress(' ');
      } else if (e.key.length === 1 && /^[\p{L}]$/u.test(e.key)) {
        e.preventDefault();
        handleNameKeyPress(e.key.toLocaleUpperCase('pt-BR'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step, handleNameBackspace, handleConfirmUnregisteredName, handleNameKeyPress]);

  // 2º PASSO: Escolher Normal (Convencional) ou Preferencial
  const handleSelectPriority = (chosen: TicketPriority) => {
    playTapBeep();
    setPriority(chosen);
    setErrorMsg('');
    // Avança para o 3º e último passo: escolher o Tipo / Setor
    setStep('choose_sector');
  };

  // 3º PASSO: Escolher o Tipo de Atendimento / Setor e gerar senha
  const handleSelectSector = async (sectorId: string) => {
    if (loading) return;
    playTapBeep();
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cpf: cpfDigits.length === 11 ? cleanCpf(cpfDigits) : null,
          erpId,
          isNewCustomer,
          fullName: customerName,
          sectorId,
          priority,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Erro ao gerar atendimento.');
        setLoading(false);
        return;
      }
      setCreatedTicket(data);
      setStep('done');
    } catch {
      setErrorMsg('Sem conexão com o servidor.');
    } finally {
      setLoading(false);
    }
  };

  const sectors = snapshot?.sectors || [];
  const containerWidthClass =
    step === 'unregistered_name' ? 'max-w-[396px]' : 'max-w-[325px]';

  return (
    <div className="min-h-dvh w-full bg-white text-slate-900 flex items-center justify-center p-6 relative select-none overflow-hidden">
      {/* Botão de Tela Cheia (bem visível fora de tela cheia e discreto após ativar) */}
      <button
        type="button"
        onClick={toggleFullscreen}
        className={`touch-btn fixed top-6 right-6 z-20 inline-flex items-center gap-1.5 rounded-xl font-bold text-xs transition-all ${
          isFullscreen
            ? 'p-2.5 bg-slate-100/80 text-slate-400 hover:text-slate-700 opacity-50 hover:opacity-100'
            : 'px-3.5 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 shadow-sm'
        }`}
        title={isFullscreen ? 'Sair da Tela Cheia' : 'Ativar Tela Cheia'}
      >
        {isFullscreen ? (
          <Minimize2 className="w-4 h-4" />
        ) : (
          <>
            <Maximize2 className="w-4 h-4" />
            Tela Cheia
          </>
        )}
      </button>

      {/* BLOCO COMPACTO (+20%) E 100% CENTRALIZADO NA TELA */}
      <div
        className={`w-full ${containerWidthClass} mx-auto flex flex-col items-center justify-center text-center transition-all`}
      >
        {/* ================================================================= */}
        {/* 1º PASSO: DIGITAR CPF (OU BOTÃO CLIENTE NOVO / SEM CADASTRO)      */}
        {/* ================================================================= */}
        {step === 'cpf' && (
          <div className="w-full space-y-3.5">
            <div className="pb-1 flex justify-center">
              <BrandLogo
                logoUrl={snapshot?.settings.logoUrl}
                storeName={snapshot?.settings.storeName}
                size="md"
              />
            </div>

            <h1 className="text-xl font-extrabold italic text-slate-900">
              Digite seu CPF para iniciar
            </h1>

            {/* Visor do CPF */}
            <div className="bg-slate-100 border border-slate-300 rounded-xl py-3 px-4">
              <div className="text-xl font-mono font-bold tracking-wider text-slate-900">
                {cpfDigits ? (
                  formatCpf(cpfDigits)
                ) : (
                  <span className="text-slate-400">000.000.000-00</span>
                )}
              </div>
              <div className="mt-2 h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#1868c7] transition-all duration-150"
                  style={{ width: `${(cpfDigits.length / 11) * 100}%` }}
                />
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">
                {errorMsg}
              </p>
            )}

            {loading && (
              <p className="text-xs font-semibold text-blue-600 animate-pulse">
                Consultando cadastro...
              </p>
            )}

            {/* Teclado numérico centralizado (+20%) */}
            <div className="grid grid-cols-3 gap-2 max-w-[260px] mx-auto pt-0.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={loading}
                  onClick={() => handleDigitPress(digit)}
                  className="touch-btn h-12 rounded-lg bg-slate-100 hover:bg-slate-200 active:bg-[#1868c7] active:text-white border border-slate-300 text-lg font-extrabold text-slate-800 transition-colors"
                >
                  {digit}
                </button>
              ))}

              <button
                type="button"
                disabled={loading || cpfDigits.length === 0}
                onClick={handleCpfClear}
                className="touch-btn h-12 rounded-lg bg-slate-200 hover:bg-slate-300 text-xs font-extrabold uppercase text-slate-700 disabled:opacity-40"
              >
                Limpar
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => handleDigitPress('0')}
                className="touch-btn h-12 rounded-lg bg-slate-100 hover:bg-slate-200 active:bg-[#1868c7] active:text-white border border-slate-300 text-lg font-extrabold text-slate-800 transition-colors"
              >
                0
              </button>

              <button
                type="button"
                disabled={loading || cpfDigits.length === 0}
                onClick={handleCpfBackspace}
                className="touch-btn h-12 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 flex items-center justify-center disabled:opacity-40"
                aria-label="Apagar"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>

            {/* Botão para Cliente Novo / Sem Cadastro */}
            <div className="pt-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => startUnregisteredFlow(false)}
                className="touch-btn w-full py-3 px-4 rounded-lg bg-[#1e5130] hover:bg-[#164025] active:scale-[0.98] text-white text-xs font-extrabold uppercase tracking-wide shadow-sm"
              >
                Cliente Novo / Sem Cadastro
              </button>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* AVISO CPF NÃO ENCONTRADO -> CONTINUAR SEM CADASTRO                */}
        {/* ================================================================= */}
        {step === 'not_found' && (
          <div className="w-full space-y-3.5 bg-slate-50 border border-slate-200 rounded-2xl p-5">
            <p className="text-xs font-mono font-bold text-slate-500">
              CPF: {formatCpf(cpfDigits)}
            </p>
            <h2 className="text-base font-extrabold text-slate-900">
              Cadastro não encontrado para este CPF
            </h2>
            <p className="text-sm text-slate-600 leading-snug">
              Continue como <strong>Cliente Novo / Sem Cadastro</strong> informando seu nome para
              ser chamado:
            </p>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => startUnregisteredFlow(true)}
                className="touch-btn w-full py-3 px-4 rounded-lg bg-[#1e5130] hover:bg-[#164025] text-white text-sm font-extrabold uppercase shadow-sm"
              >
                Digitar meu Nome
              </button>

              <button
                type="button"
                onClick={resetTotem}
                className="touch-btn w-full py-2.5 px-4 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold"
              >
                Digitar outro CPF
              </button>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* DIGITAR NOME COM TECLADO VIRTUAL ABERTO AUTOMATICAMENTE NA TELA   */}
        {/* ================================================================= */}
        {step === 'unregistered_name' && (
          <div className="w-full space-y-3">
            <h2 className="text-xl font-extrabold italic text-slate-900">Digite seu Nome</h2>
            <p className="text-xs text-slate-500 -mt-1">
              Você será chamado por este nome na TV
            </p>

            {/* Visor do Nome com cursor piscando */}
            <div className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-100 border-2 border-[#1868c7] flex items-center justify-center">
              {customerName ? (
                <span className="text-base font-extrabold text-slate-900 tracking-wide break-all">
                  {customerName}
                  <span className="inline-block w-0.5 h-5 bg-[#1868c7] ml-0.5 align-middle animate-pulse" />
                </span>
              ) : (
                <span className="text-sm font-medium text-slate-400">
                  Toque nas letras abaixo...
                </span>
              )}
            </div>

            {errorMsg && <p className="text-xs font-semibold text-rose-600">{errorMsg}</p>}

            {/* TECLADO VIRTUAL QWERTY INTEGRADO (+20%) */}
            <div className="bg-slate-100 border border-slate-200 rounded-xl p-2.5 space-y-1.5 shadow-inner">
              {/* Linha 1: Q - P */}
              <div className="grid grid-cols-10 gap-1.5">
                {KEYBOARD_ROW_1.map((letter) => (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => handleNameKeyPress(letter)}
                    className="touch-btn h-11 rounded-md bg-white hover:bg-slate-50 active:bg-[#1868c7] active:text-white border border-slate-300 text-sm font-extrabold text-slate-800 shadow-sm"
                  >
                    {letter}
                  </button>
                ))}
              </div>

              {/* Linha 2: A - Ç */}
              <div className="grid grid-cols-10 gap-1.5">
                {KEYBOARD_ROW_2.map((letter) => (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => handleNameKeyPress(letter)}
                    className="touch-btn h-11 rounded-md bg-white hover:bg-slate-50 active:bg-[#1868c7] active:text-white border border-slate-300 text-sm font-extrabold text-slate-800 shadow-sm"
                  >
                    {letter}
                  </button>
                ))}
              </div>

              {/* Linha 3: Z - M + Apagar */}
              <div className="grid grid-cols-10 gap-1.5">
                {KEYBOARD_ROW_3.map((letter) => (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => handleNameKeyPress(letter)}
                    className="touch-btn h-11 rounded-md bg-white hover:bg-slate-50 active:bg-[#1868c7] active:text-white border border-slate-300 text-sm font-extrabold text-slate-800 shadow-sm"
                  >
                    {letter}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={handleNameBackspace}
                  disabled={customerName.length === 0}
                  className="touch-btn col-span-3 h-11 rounded-md bg-rose-100 hover:bg-rose-200 active:bg-rose-600 active:text-white border border-rose-200 text-rose-700 flex items-center justify-center gap-1 text-xs font-extrabold uppercase disabled:opacity-40"
                >
                  <Delete className="w-4 h-4" /> Apagar
                </button>
              </div>

              {/* Linha 4: Limpar + Barra de Espaço */}
              <div className="grid grid-cols-10 gap-1.5">
                <button
                  type="button"
                  onClick={handleNameClear}
                  disabled={customerName.length === 0}
                  className="touch-btn col-span-3 h-11 rounded-md bg-slate-200 hover:bg-slate-300 text-xs font-extrabold uppercase text-slate-700 disabled:opacity-40"
                >
                  Limpar
                </button>

                <button
                  type="button"
                  onClick={() => handleNameKeyPress(' ')}
                  className="touch-btn col-span-7 h-11 rounded-md bg-white hover:bg-slate-50 active:bg-[#1868c7] active:text-white border border-slate-300 text-xs font-extrabold uppercase tracking-wider text-slate-700 shadow-sm"
                >
                  Espaço
                </button>
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleConfirmUnregisteredName}
                className="touch-btn w-full py-3 rounded-lg bg-[#1868c7] hover:bg-[#1457a8] active:scale-[0.98] text-white text-sm font-extrabold uppercase tracking-wide shadow-sm"
              >
                Continuar →
              </button>

              <button
                type="button"
                onClick={resetTotem}
                className="touch-btn inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-800 py-1"
              >
                <ArrowLeft className="w-4 h-4" /> Voltar
              </button>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* 2º PASSO: ESCOLHER ATENDIMENTO CONVENCIONAL (NORMAL) OU PREF.     */}
        {/* ================================================================= */}
        {step === 'priority' && (
          <div className="w-full space-y-4">
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#1e5130] truncate">Olá, {customerName}!</p>
              <h2 className="text-xl font-extrabold italic text-slate-900">Podemos Ajudar?</h2>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => handleSelectPriority('normal')}
                className="touch-btn w-full rounded-xl bg-[#6c7eb5] hover:bg-[#5c6ea5] active:scale-[0.98] px-5 py-4 text-left shadow-sm transition-all"
              >
                <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-900">
                  ATENDIMENTO
                </span>
                <span className="block text-lg font-extrabold uppercase tracking-wide text-white leading-tight mt-0.5">
                  CONVENCIONAL
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectPriority('preferential')}
                className="touch-btn w-full rounded-xl bg-[#c62332] hover:bg-[#b01c2a] active:scale-[0.98] px-5 py-4 text-left shadow-sm transition-all flex items-center justify-between gap-2"
              >
                <div>
                  <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-950">
                    ATENDIMENTO
                  </span>
                  <span className="block text-lg font-extrabold uppercase tracking-wide text-white leading-tight mt-0.5">
                    PREFERENCIAL
                  </span>
                </div>

                <div className="shrink-0 bg-[#d63384]/65 px-2.5 py-1.5 rounded-md flex items-center gap-1 text-white">
                  <Accessibility className="w-5 h-5" />
                  <span className="text-xs font-extrabold leading-none">60+</span>
                </div>
              </button>
            </div>

            <button
              type="button"
              onClick={resetTotem}
              className="touch-btn inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-800 pt-1"
            >
              <ArrowLeft className="w-4 h-4" /> Cancelar
            </button>
          </div>
        )}

        {/* ================================================================= */}
        {/* 3º PASSO (POR ÚLTIMO): ESCOLHER O TIPO DE SERVIÇO / SETOR         */}
        {/* ================================================================= */}
        {step === 'choose_sector' && (
          <div className="w-full space-y-3">
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold italic text-slate-900">
                {priority === 'preferential'
                  ? 'Atendimento Preferencial!'
                  : 'Atendimento Convencional!'}
              </h2>
              <p className="text-sm font-semibold text-slate-600 truncate">{customerName}</p>
            </div>

            {errorMsg && <p className="text-xs font-semibold text-rose-600">{errorMsg}</p>}

            <div className="space-y-2 pt-1">
              {sectors.map((sector) => {
                const isGreen =
                  sector.color === 'emerald' ||
                  sector.id === 'pagamentos' ||
                  sector.id === 'contratacao';
                return (
                  <button
                    key={sector.id}
                    type="button"
                    disabled={loading}
                    onClick={() => handleSelectSector(sector.id)}
                    className={`touch-btn w-full py-3 px-4 rounded-lg text-sm font-extrabold uppercase tracking-wide text-white shadow-sm active:scale-[0.98] transition-transform ${
                      isGreen
                        ? 'bg-[#1e5130] hover:bg-[#174025]'
                        : 'bg-[#1868c7] hover:bg-[#1457a8]'
                    }`}
                  >
                    {sector.name}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-5 pt-1.5">
              <button
                type="button"
                onClick={() => setStep('priority')}
                className="touch-btn inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-slate-800"
              >
                <ArrowLeft className="w-4 h-4" /> Voltar
              </button>
              <button
                type="button"
                onClick={resetTotem}
                className="touch-btn text-sm font-semibold text-rose-600 hover:text-rose-700"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* CONFIRMAÇÃO FINAL                                                 */}
        {/* ================================================================= */}
        {step === 'done' && createdTicket && (
          <div className="w-full bg-white border-2 border-[#1e5130] rounded-2xl p-5 space-y-3.5 shadow-lg">
            <div className="space-y-1">
              <CheckCircle2 className="w-12 h-12 text-[#1e5130] mx-auto" />
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#1e5130]">
                {createdTicket.alreadyWaiting
                  ? 'Atendimento Atualizado!'
                  : 'Atendimento Confirmado!'}
              </p>
              <h2 className="text-lg font-black text-slate-900 leading-snug">
                {createdTicket.ticket.customerName}
              </h2>
              <p className="text-xs font-bold text-[#1868c7]">
                {createdTicket.ticket.sectorName}
                {createdTicket.ticket.priority === 'preferential' ? ' • Preferencial' : ''}
              </p>
            </div>

            {/* AVISO EM DESTAQUE: SENHA DIGITAL */}
            <div className="bg-amber-50 border-2 border-amber-400 rounded-xl p-4 space-y-2">
              <div className="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full bg-amber-500 text-slate-950 text-xs font-black uppercase tracking-wide">
                <Tv className="w-4 h-4" />
                Senha Digital
              </div>

              <p className="text-base font-black text-slate-900 leading-snug">
                Senha digital, aguardar o nome ser chamado no telão.
              </p>
            </div>

            <button
              type="button"
              onClick={resetTotem}
              className="touch-btn w-full py-3 rounded-xl bg-[#1e5130] hover:bg-[#164025] text-white text-sm font-extrabold uppercase shadow-sm"
            >
              OK, Entendi ({countdown}s)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
