import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/api';
import { useDataState } from '../../data/DataProvider';
import { useScreenFocused } from '../../navigation/focus';

export function useBrokerageAvailability() {
  const focused = useScreenFocused();
  const { online } = useDataState();
  const status = useQuery({
    queryKey: ['public', api.origin, 'brokerage-availability'],
    enabled: focused && online !== false,
    queryFn: ({ signal }) => api.brokerageEnabled(signal),
    refetchInterval: focused && online !== false ? 30_000 : false,
  });
  return { ...status, offline: online === false };
}
