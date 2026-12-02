let audioCtx: AudioContext | null = null;
let announcementQueue: Promise<void> = Promise.resolve();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
    }
  }
  return audioCtx;
}

export async function unlockAudio(): Promise<boolean> {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume();
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
    await playChime();
    return true;
  } catch {
    return false;
  }
}

export function playChime(): Promise<void> {
  return new Promise((resolve) => {
    const ctx = getAudioContext();
    if (!ctx) {
      resolve();
      return;
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 523.25, start: 0, duration: 0.26 },
      { freq: 659.25, start: 0.15, duration: 0.26 },
      { freq: 783.99, start: 0.3, duration: 0.5 },
    ];

    notes.forEach(({ freq, start, duration }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);

      gain.gain.setValueAtTime(0.001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.26, now + start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + start);
      osc.stop(now + start + duration + 0.02);
    });

    setTimeout(resolve, 850);
  });
}

export function playTapBeep(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  } catch {
    // ignora falha silenciosa
  }
}

/**
 * Formata o nome do guichê/mesa para pronúncia natural (ex: "Guichê 05" -> "Guichê 5")
 * e monta uma frase cordial, natural e sem formalidade excessiva.
 */
function buildFriendlyCallPhrase(params: {
  customerName: string;
  deskName: string;
  priority: 'normal' | 'preferential';
  isRecall?: boolean;
}): string {
  // Remove zero à esquerda ("Guichê 05" -> "Guichê 5") para não falar "zero cinco"
  const spokenDesk = params.deskName.replace(/\b0+(\d+)\b/g, '$1').trim();
  const isFeminine = /^(mesa|sala|cabine)\b/i.test(spokenDesk);
  const prepTo = isFeminine ? 'à' : 'ao';
  const prepIn = isFeminine ? 'na' : 'no';

  if (params.isRecall) {
    return `${params.customerName}, estamos aguardando você ${prepIn} ${spokenDesk}.`;
  }

  if (params.priority === 'preferential') {
    return `Olá, ${params.customerName}! Atendimento preferencial ${prepIn} ${spokenDesk}, por favor.`;
  }

  return `Olá, ${params.customerName}! Pode vir ${prepTo} ${spokenDesk}, por favor.`;
}

async function playNeuralMaleTtsFromServer(text: string): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(`/api/tts?text=${encodeURIComponent(text)}`, {
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) return false;

    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength === 0) return false;

    const decoded = await ctx.decodeAudioData(arrayBuffer);

    await new Promise<void>((resolve) => {
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.connect(ctx.destination);
      source.onended = () => resolve();
      source.start(0);
    });

    return true;
  } catch {
    return false;
  }
}

function speakFallbackLocalMale(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR';
      utterance.rate = 1.0;
      utterance.volume = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const ptBrVoices = voices.filter((v) =>
        v.lang.toLowerCase().replace('_', '-').startsWith('pt-br')
      );

      // Prioriza vozes masculinas caso esteja sem internet para o TTS neural
      const maleVoice = ptBrVoices.find((v) =>
        /antonio|daniel|fabio|donato|humberto|julio|nicolau|valerio|ricardo|felipe|male|masculin/i.test(
          v.name
        )
      );

      const fallbackVoice =
        maleVoice ||
        ptBrVoices.find((v) => !/francisca|maria|luciana|thalita|leila|giovanna|female/i.test(v.name)) ||
        ptBrVoices[0] ||
        voices.find((v) => v.lang.toLowerCase().startsWith('pt'));

      if (fallbackVoice) {
        utterance.voice = fallbackVoice;
      }
      utterance.pitch = maleVoice ? 1.0 : 0.85;

      const fallbackTimer = setTimeout(resolve, 9000);
      utterance.onend = () => {
        clearTimeout(fallbackTimer);
        resolve();
      };
      utterance.onerror = () => {
        clearTimeout(fallbackTimer);
        resolve();
      };

      window.speechSynthesis.speak(utterance);
    } catch {
      resolve();
    }
  });
}

export function announceCall(params: {
  customerName: string;
  deskName: string;
  priority: 'normal' | 'preferential';
  isRecall?: boolean;
  voiceEnabled: boolean;
}): void {
  announcementQueue = announcementQueue.then(async () => {
    await playChime();
    if (!params.voiceEnabled) return;

    const speechText = buildFriendlyCallPhrase(params);

    // Usa voz masculina neural natural (Antonio) gerada no servidor, com fallback local offline
    const playedNeural = await playNeuralMaleTtsFromServer(speechText);
    if (!playedNeural) {
      await speakFallbackLocalMale(speechText);
    }
  });
}
