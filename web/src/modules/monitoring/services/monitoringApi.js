import apiClient from '../../../lib/apiClient';

export async function fetchTeams({ leadersOnly = false, signal } = {}) {
  return apiClient.get(leadersOnly ? '/teams' : '/teams/all', { signal });
}

export async function fetchMonitoringLastUpdate({ signal } = {}) {
  return apiClient.get('/monitoring/last-update', { signal });
}
