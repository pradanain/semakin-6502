import { useEffect, useState } from 'react';

import { isRequestCanceled } from '@/lib/apiClient';
import { handleAxiosError, showWarning } from '@/utils/alerts';

import { fetchTeams } from '../services/monitoringApi';

export function useMonitoringTeams(role) {
  const [teams, setTeams] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const loadTeams = async () => {
      try {
        const roles = String(role || '').split('|');
        const leadersOnly =
          roles.includes('ketua') && !roles.some((item) => item === 'admin' || item === 'pimpinan');
        const res = await fetchTeams({ leadersOnly, signal: controller.signal });
        const data = res?.data;
        if (typeof data === 'string' && data.trim().startsWith('<')) {
          if (!cancelled) {
            showWarning('Gagal mengambil tim', 'Respon tidak valid');
            setTeams([]);
          }
          return;
        }
        if (!Array.isArray(data)) {
          if (!cancelled) {
            showWarning('Gagal mengambil tim', 'Data tim tidak valid');
            setTeams([]);
          }
          return;
        }
        if (!cancelled) setTeams(data);
      } catch (err) {
        if (isRequestCanceled(err)) return;
        if (!cancelled) handleAxiosError(err, 'Gagal mengambil tim');
      }
    };

    loadTeams();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [role]);

  return { teams };
}
