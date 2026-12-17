import { useEffect, useState } from 'react';

import { isRequestCanceled } from '@/lib/apiClient';

import { fetchMonitoringLastUpdate } from '../services/monitoringApi';

const POLL_INTERVAL = 60000;

export function useMonitoringLastUpdate() {
  const [fetchedAt, setFetchedAt] = useState('');
  const [lastReportUpdate, setLastReportUpdate] = useState('');

  useEffect(() => {
    let cancelled = false;
    let activeController = null;

    const load = async () => {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      try {
        const res = await fetchMonitoringLastUpdate({ signal: controller.signal });
        if (cancelled || controller.signal.aborted) return;

        const fetchedFromResponse =
          res?.data?.fetchedAt ??
          (res?.headers?.date ? new Date(res.headers.date).toISOString() : null) ??
          null;

        if (fetchedFromResponse) {
          setFetchedAt(fetchedFromResponse);
        } else if (!cancelled) {
          setFetchedAt((prev) => prev || new Date().toISOString());
        }

        const reportUpdate = res?.data?.lastUpdate;
        if (reportUpdate) {
          setLastReportUpdate(reportUpdate);
        }
      } catch (error) {
        if (isRequestCanceled(error)) return;
        if (!cancelled) {
          setFetchedAt((prev) => prev || '');
        }
      }
    };

    load();
    const id = setInterval(load, POLL_INTERVAL);

    return () => {
      cancelled = true;
      activeController?.abort();
      clearInterval(id);
    };
  }, []);

  return { fetchedAt, lastReportUpdate };
}
