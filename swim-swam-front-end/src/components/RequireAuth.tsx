import React from 'react';
import { Navigate } from 'react-router-dom';
import { authApi } from '@/services/authApi';

type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [status, setStatus] = React.useState<AuthStatus>('loading');

  React.useEffect(() => {
    let isMounted = true;

    authApi.getCurrentUser()
      .then((user) => {
        if (isMounted) setStatus(user ? 'authenticated' : 'anonymous');
      })
      .catch(() => {
        if (isMounted) setStatus('anonymous');
      });

    return () => {
      isMounted = false;
    };
  }, []);

  if (status === 'loading') return null;
  if (status === 'anonymous') return <Navigate to='/' replace />;
  return <>{children}</>;
};

export default RequireAuth;
