"use client";
import { useEffect, useRef, useCallback, useState } from "react";
import type { WsEvent } from "@/types/liveQuiz";
import { wsBase } from "@/lib/api";

type ConnectionState = "connecting" | "open" | "closed" | "error";

interface Options {
  quizId: string;
  onEvent: (event: WsEvent) => void;
  enabled?: boolean;
  /** Servidor recusou/fechou a conexão por falta de acesso (ex.: participante removido). */
  onForbidden?: () => void;
}

const RECONNECT_DELAY_MS = 2000;

export function useLiveQuizSocket({ quizId, onEvent, enabled = true, onForbidden }: Options) {
  const wsRef = useRef<WebSocket | null>(null);
  const [state, setState] = useState<ConnectionState>("connecting");
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const onForbiddenRef = useRef(onForbidden);
  onForbiddenRef.current = onForbidden;

  useEffect(() => {
    if (!enabled || !quizId) return;

    // Cada execução do efeito tem o seu "disposed": depois do cleanup, nenhum socket
    // desta execução reconecta nem entrega eventos. Sem isso, um socket fechado ainda
    // conectando (navegação rápida, StrictMode) disparava a reconexão e ficava órfão,
    // repetindo eventos em outras páginas.
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const url = `${wsBase()}/ws/quiz/${quizId}/`;

    const connect = () => {
      if (disposed) return;
      setState("connecting");
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) { ws.close(1000); return; }
        setState("open");
        // Keepalive ping a cada 25s
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ event: "ping" }));
        }, 25_000);
      };

      ws.onmessage = (e) => {
        if (disposed) return;
        try {
          const data: WsEvent = JSON.parse(e.data);
          onEventRef.current(data);
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => { if (!disposed) setState("error"); };

      ws.onclose = (e) => {
        if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
        if (wsRef.current === ws) wsRef.current = null;
        if (disposed) return;
        setState("closed");
        // 4003: sem acesso (removido da sala). Pode chegar sem o evento participant_removed
        // quando a conexão caiu e o servidor recusou a reconexão.
        if (e.code === 4003) { onForbiddenRef.current?.(); return; }
        // Reconecta automaticamente (exceto desconexão intencional / sem autenticação)
        if (e.code !== 1000 && e.code !== 4001) {
          reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS);
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws && (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)) {
        ws.close(1000);
      }
    };
  }, [quizId, enabled]);

  const send = useCallback((data: object) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data));
    }
  }, []);

  return { state, send };
}
