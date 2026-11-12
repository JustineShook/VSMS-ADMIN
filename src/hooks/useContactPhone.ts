import { useEffect, useState } from 'react';
import { useAuth } from './useAuth';
import { subscribeContactPhone } from '../services/contactProfile';

export function useContactPhone() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [state, setState] = useState({ uid, number: '', loading: true, error: '' });
  useEffect(() => {
    if (!uid) return;
    let active = true;
    setState({ uid, number: '', loading: true, error: '' });
    const unsubscribe = subscribeContactPhone(uid,
      number => { if (active) setState({ uid, number, loading: false, error: '' }); },
      () => { if (active) setState({ uid, number: '', loading: false, error: 'Could not load your saved contact number. You can enter it and retry saving.' }); });
    return () => { active = false; unsubscribe(); };
  }, [uid]);
  return state.uid === uid && uid ? state : { uid, number: '', loading: !!uid, error: '' };
}
