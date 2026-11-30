import React from 'react';
import Hamburger from '@/components/ui/hamburger';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { authApi, SESSION_EXPIRED_EVENT, type AuthUser } from '@/services/authApi';
import { useLocation, useNavigate } from 'react-router-dom';

const HamburgerMenu: React.FC = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [signingOut, setSigningOut] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    void authApi.getCurrentUser()
      .then((currentUser) => { if (active) setUser(currentUser); })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Failed to check your session');
      })
      .finally(() => { if (active) setLoading(false); });
    const handleExpired = () => {
      active = false;
      setUser(null);
      setLoading(false);
      setError('');
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, handleExpired);
    return () => {
      active = false;
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleExpired);
    };
  }, []);

  const signOut = async () => {
    setSigningOut(true);
    setError('');
    try {
      await authApi.signOut();
      setUser(null);
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
      navigate('/');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Failed to sign out');
    } finally {
      setSigningOut(false);
    }
  };

  const buttonClass = 'justify-start text-white hover:bg-slate-800 cursor-pointer';
  return (
    <div className='absolute top-6 right-6 z-10'>
      <Popover>
        <PopoverTrigger asChild>
          <div>
            <Hamburger />
          </div>
        </PopoverTrigger>
        <PopoverContent align='end' className='w-56 bg-slate-900 border-slate-700 p-2'>
          <div className='flex flex-col gap-1'>
            {user ? <div className='truncate px-3 py-2 text-sm text-slate-300'>{user.email}</div> : null}
            {pathname !== '/' ? <Button type='button' variant='ghost' className={buttonClass} onClick={() => navigate('/')}>Home</Button> : null}
            {pathname !== '/search-competitions' ? <Button type='button' variant='ghost' className={buttonClass} onClick={() => navigate('/search-competitions')}>Search competitions</Button> : null}
            {user && pathname !== '/user-settings' ? <Button type='button' variant='ghost' className={buttonClass} onClick={() => navigate('/user-settings')}>My page</Button> : null}
            {user?.isAdmin && pathname !== '/adminPage' ? <Button type='button' variant='ghost' className={buttonClass} onClick={() => navigate('/adminPage')}>Admin settings</Button> : null}
            {user ? (
              <Button type='button' variant='ghost' className={buttonClass} disabled={signingOut} onClick={() => void signOut()}>Sign out</Button>
            ) : !loading && !error && !pathname.startsWith('/sign-in') ? (
              <Button type='button' variant='ghost' className={buttonClass} onClick={() => navigate('/sign-in')}>Sign in</Button>
            ) : null}
            {error ? <p role='alert' className='px-3 py-2 text-sm text-red-300'>{error}</p> : null}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
};

export default HamburgerMenu;
