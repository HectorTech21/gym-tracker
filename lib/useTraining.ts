"use client";

/**
 * Datos del calendario y la racha: sesiones del servidor (o su copia offline)
 * + las que solo están en la cola del móvil + objetivo semanal sacado de las rutinas.
 */
import { useEffect, useMemo, useState } from "react";
import { fetchRoutines, fetchTrainingSessions } from "./data";
import { localDateISO } from "./format";
import { useOutbox } from "./outbox";
import { localSessions } from "./recovery";
import { mergeSessions, streakStats, weeklyTarget, type StreakStats, type TrainingSession } from "./training/calendar";

export interface TrainingData {
  loading: boolean;
  fromCache: boolean;
  todayISO: string;
  sessions: TrainingSession[];
  stats: StreakStats;
}

export function useTraining(): TrainingData | null {
  const outbox = useOutbox();
  const [server, setServer] = useState<{ sessions: TrainingSession[]; fromCache: boolean } | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [todayISO, setTodayISO] = useState<string | null>(null);

  useEffect(() => {
    setTodayISO(localDateISO());
    void fetchTrainingSessions().then(setServer);
    fetchRoutines()
      .then((r) => setTarget(weeklyTarget(r)))
      .catch(() => setTarget(0));
  }, []);

  return useMemo(() => {
    if (!server || target === null || !todayISO) return null;
    const local = localSessions(outbox.pending, outbox.failed.map((f) => f.op));
    const sessions = mergeSessions(server.sessions, local);
    return { loading: false, fromCache: server.fromCache, todayISO, sessions, stats: streakStats(sessions, target, todayISO) };
  }, [server, target, todayISO, outbox.pending, outbox.failed]);
}
