import { useCallback, useEffect, useState } from 'react';
import LandingPage from './pages/LandingPage.jsx';
import RoomPage from './pages/RoomPage.jsx';
import ToastContainer from './components/ToastContainer.jsx';
import IntroSplash from './components/IntroSplash.jsx';
import {
  ROOM_CODE_REGEX,
  getOrCreateClientId,
  getSavedDisplayName,
} from './lib/config.js';

function parseRoomCodeFromLocation() {
  const pathMatch = window.location.pathname.match(/^\/room\/(\d{6})\/?$/);
  if (pathMatch) return pathMatch[1];
  const queryCode = new URLSearchParams(window.location.search).get('room');
  if (queryCode && ROOM_CODE_REGEX.test(queryCode)) return queryCode;
  return '';
}

export default function App() {
  const [activeRoom, setActiveRoom] = useState(() => {
    const code = parseRoomCodeFromLocation();
    const savedName = getSavedDisplayName();
    if (code && savedName) {
      return {
        code,
        name: savedName,
        clientId: getOrCreateClientId(),
      };
    }
    return null;
  });

  const [initialCode, setInitialCode] = useState(() => parseRoomCodeFromLocation());
  const [initialError, setInitialError] = useState('');
  const [toasts, setToasts] = useState([]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  // Support browser Back/Forward navigation
  useEffect(() => {
    const onPopState = () => {
      const code = parseRoomCodeFromLocation();
      if (!code) {
        setActiveRoom(null);
        setInitialCode('');
      } else {
        setInitialCode(code);
        const savedName = getSavedDisplayName();
        if (savedName) {
          setActiveRoom({
            code,
            name: savedName,
            clientId: getOrCreateClientId(),
          });
        } else {
          setActiveRoom(null);
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleEnterRoom = useCallback(({ code, name, clientId }) => {
    setInitialError('');
    setActiveRoom({ code, name, clientId });
    const targetPath = `/room/${code}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ roomCode: code }, '', targetPath);
    }
  }, []);

  const handleLeaveRoom = useCallback(
    (errorMessage = '') => {
      setActiveRoom(null);
      setInitialCode('');
      setInitialError(typeof errorMessage === 'string' ? errorMessage : '');
      if (window.location.pathname !== '/') {
        window.history.pushState({}, '', '/');
      }
    },
    []
  );

  return (
    <>
      <IntroSplash />
      {activeRoom ? (
        <RoomPage
          key={activeRoom.code}
          code={activeRoom.code}
          displayName={activeRoom.name}
          clientId={activeRoom.clientId}
          onLeaveRoom={handleLeaveRoom}
          notify={notify}
        />
      ) : (
        <LandingPage
          onEnterRoom={handleEnterRoom}
          initialCode={initialCode}
          initialError={initialError}
          notify={notify}
        />
      )}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
