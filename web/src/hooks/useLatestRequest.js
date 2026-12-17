import { useCallback, useEffect, useRef } from 'react';

export default function useLatestRequest() {
  const activeController = useRef(null);

  const startRequest = useCallback(() => {
    activeController.current?.abort();
    const controller = new AbortController();
    activeController.current = controller;
    return controller;
  }, []);

  const isLatestRequest = useCallback(
    (controller) => activeController.current === controller && !controller.signal.aborted,
    []
  );

  useEffect(
    () => () => {
      activeController.current?.abort();
    },
    []
  );

  return { startRequest, isLatestRequest };
}
