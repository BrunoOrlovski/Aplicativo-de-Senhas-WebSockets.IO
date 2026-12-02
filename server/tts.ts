import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const VOICE_NAME = process.env.TTS_VOICE || 'pt-BR-AntonioNeural';
const MAX_CACHE_ITEMS = 60;
const audioCache = new Map<string, Buffer>();

export async function synthesizeMaleSpeechMp3(text: string): Promise<Buffer> {
  const cleanText = text.trim().slice(0, 260);
  if (!cleanText) {
    throw new Error('Texto vazio para síntese de voz.');
  }

  const cached = audioCache.get(cleanText);
  if (cached) {
    return cached;
  }

  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(VOICE_NAME, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Timeout na síntese de voz neural.'));
      }, 5000);

      const chunks: Buffer[] = [];
      const { audioStream } = tts.toStream(cleanText, {
        rate: '+4%',
        pitch: '+0Hz',
      });

      audioStream.on('data', (chunk: Buffer) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });

      audioStream.on('end', () => {
        clearTimeout(timeout);
        const finalBuf = Buffer.concat(chunks);
        if (finalBuf.length === 0) {
          reject(new Error('Áudio vazio retornado pelo TTS.'));
        } else {
          resolve(finalBuf);
        }
      });

      audioStream.on('error', (err: Error) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    if (audioCache.size >= MAX_CACHE_ITEMS) {
      const oldestKey = audioCache.keys().next().value;
      if (oldestKey) audioCache.delete(oldestKey);
    }
    audioCache.set(cleanText, buffer);

    return buffer;
  } finally {
    try {
      tts.close();
    } catch {
      // ignora erro ao fechar socket
    }
  }
}
