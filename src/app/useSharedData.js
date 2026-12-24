import { useCallback, useEffect, useRef, useState } from "react";
import { demoMode, supabase } from "../services/supabaseRuntime.js";
import { normalizeAppState } from "../services/appState.js";
import { DEMO_DATA, DEMO_STORAGE_KEY } from "../demo/demoData.js";

/**
 * Leitura e gravação dos dados compartilhados (tabela public.app_state, id=1).
 * Retirado de App.jsx sem mudar o comportamento: mesma consulta, mesma
 * atualização a cada 15 s e mesma proteção por versão contra sobrescrita.
 */
const COLLECTIONS = ["freights", "fuelings", "expenses", "receivables", "employees", "trucks", "categories"];
const emptyData = () => Object.fromEntries(COLLECTIONS.map((key) => [key, []]));

export function useSharedData({ session, readOnly }) {
  const [data, setData] = useState(emptyData);
  const [version, setVersion] = useState(0);
  const [dataError, setDataError] = useState("");
  const [loadingData, setLoadingData] = useState(false);
  const pendingLoad = useRef(null);
  const loadedVersion = useRef(null);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    // Evita duas consultas simultâneas: quem chamar durante uma leitura espera a mesma.
    if (pendingLoad.current) return pendingLoad.current;
    const request = (async () => {
      if ((!supabase && !demoMode) || !session) return;
      if (!silent) { setLoadingData(true); setDataError(""); }
      try {
        if (demoMode) {
          const saved = window.localStorage.getItem(DEMO_STORAGE_KEY);
          const demoData = saved ? JSON.parse(saved) : DEMO_DATA;
          setData({ ...DEMO_DATA, ...demoData });
          setVersion(Number(window.localStorage.getItem(`${DEMO_STORAGE_KEY}:version`)) || 0);
          return;
        }
        const { data: row, error } = await supabase.from("app_state").select("data,version").eq("id", 1).maybeSingle();
        if (error) throw error;
        if (!row || !row.data || typeof row.data !== "object") throw new Error("O registro public.app_state (id=1) não foi encontrado ou não está visível pelas políticas RLS. Nenhum dado foi criado ou sobrescrito.");
        const nextVersion = Number(row.version) || 0;
        if (loadedVersion.current !== nextVersion) {
          loadedVersion.current = nextVersion;
          setVersion(nextVersion);
          setData(normalizeAppState(row.data));
        }
      } catch (error) { setDataError(error?.message || "Não foi possível carregar os dados do Supabase."); }
      finally { if (!silent) setLoadingData(false); }
    })();
    pendingLoad.current = request;
    try { return await request; }
    finally { if (pendingLoad.current === request) pendingLoad.current = null; }
  }, [session]);

  // Carrega ao entrar e limpa tudo ao sair.
  useEffect(() => {
    if (session) loadData();
    else { loadedVersion.current = null; setDataError(""); setVersion(0); setData(emptyData()); }
  }, [session, loadData]);

  // Atualização silenciosa a cada 15 s e ao voltar para a aba.
  useEffect(() => {
    if (!session || demoMode) return undefined;
    const refresh = () => { if (!document.hidden) loadData({ silent: true }); };
    const interval = window.setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearInterval(interval); document.removeEventListener("visibilitychange", refresh); };
  }, [session, loadData]);

  // Escrita otimista por versão: se outro computador salvar primeiro, recusamos
  // a gravação local e recarregamos os dados em vez de sobrescrever silenciosamente.
  // Devolve a nova versão, para quem continua com o formulário aberto.
  const saveData = useCallback(async (nextData, formVersion = version) => {
    if (readOnly) throw new Error("Perfil visitante: alterações não são permitidas.");
    if (!session) throw new Error("Sua sessão expirou. Entre novamente antes de salvar.");
    const next = { ...data, ...nextData };
    for (const key of COLLECTIONS) next[key] = Array.isArray(nextData[key]) ? nextData[key] : [];
    if (formVersion !== version) {
      await loadData();
      throw new Error("Os dados mudaram em outro computador. Atualizei a consulta e fechei o formulário para evitar sobrescrever alterações; abra o registro novamente e confira os valores.");
    }
    const expectedVersion = version;
    if (demoMode) {
      const nextVersion = expectedVersion + 1;
      window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(next));
      window.localStorage.setItem(`${DEMO_STORAGE_KEY}:version`, String(nextVersion));
      loadedVersion.current = nextVersion;
      setData(next); setVersion(nextVersion); setDataError("");
      return nextVersion;
    }
    if (!supabase) throw new Error("Configuração do Supabase não encontrada.");
    const { data: updated, error } = await supabase.from("app_state")
      .update({ data: next, version: expectedVersion + 1 })
      .eq("id", 1)
      .eq("version", expectedVersion)
      .select("version");
    if (error) throw new Error("O Supabase recusou a gravação. Nenhuma alteração foi confirmada: " + error.message);
    if (!updated || updated.length === 0) {
      await loadData();
      throw new Error("Outro computador alterou os dados primeiro. Atualizei a consulta e fechei o formulário; abra o registro novamente para conferir os valores.");
    }
    setData(next);
    loadedVersion.current = Number(updated[0].version) || expectedVersion + 1;
    setVersion(loadedVersion.current);
    setDataError("");
    return loadedVersion.current;
  }, [session, version, loadData, data, readOnly]);

  return { data, version, dataError, loadingData, loadData, saveData };
}
