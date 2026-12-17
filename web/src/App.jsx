import React, { Suspense } from 'react';
import { BrowserRouter } from 'react-router-dom';

import ErrorBoundaryWrapper from './components/ErrorBoundaryWrapper';
import Loading from './components/Loading';
import { useAuth } from './pages/auth/useAuth';
import AppRoutes from './routes/AppRoutes';

const LoginPage = React.lazy(() => import('./pages/auth/LoginPage'));

export default function App() {
  const { user } = useAuth();

  return (
    <ErrorBoundaryWrapper>
      <Suspense fallback={<Loading fullScreen />}>{user ? <AppRoutes /> : <LoginPage />}</Suspense>
    </ErrorBoundaryWrapper>
  );
}
