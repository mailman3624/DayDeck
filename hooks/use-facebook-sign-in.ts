import { useState } from 'react';

export function useFacebookSignIn() {
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(false);

  return {
    facebookReady: false,
    facebookLoading: loading,
    facebookError: errorMessage,
    signInWithFacebook: async () => {
      setLoading(true);
      setErrorMessage('Facebook sign-in is unavailable in this build. Use email sign-in instead.');
      setLoading(false);
    },
  };
}
