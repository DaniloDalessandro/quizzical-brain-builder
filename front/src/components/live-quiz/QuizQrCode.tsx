'use client';

import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { joinUrl, isValidPin } from '@/lib/quizJoin';

interface QuizQrCodeProps {
  pin: string;
  /** Lado do QR em px. */
  size?: number;
  caption?: string;
  className?: string;
}

/**
 * QR code que leva direto para /entrar?codigo=PIN.
 * Fundo branco fixo (também no tema escuro) para a câmera ler sem erro.
 */
export default function QuizQrCode({
  pin,
  size = 168,
  caption = 'Aponte a câmera do celular para entrar',
  className,
}: QuizQrCodeProps) {
  // A URL depende do domínio do navegador: monta só no cliente para não divergir do SSR.
  const [url, setUrl] = useState('');
  useEffect(() => { setUrl(joinUrl(pin)); }, [pin]);

  if (!isValidPin(pin)) return null;

  return (
    <div className={['flex flex-col items-center gap-2', className].filter(Boolean).join(' ')}>
      <div
        className="rounded-[14px] border shadow-sm"
        style={{ background: '#ffffff', padding: 10, width: size + 20, height: size + 20 }}
        data-testid="quiz-qr"
        data-url={url}
      >
        {url && (
          <QRCodeSVG
            value={url}
            size={size}
            level="M"
            bgColor="#ffffff"
            fgColor="#111111"
            title={`QR code para entrar no quiz com o PIN ${pin}`}
          />
        )}
      </div>
      {caption && <p className="text-[12px] text-muted-foreground text-center">{caption}</p>}
    </div>
  );
}
