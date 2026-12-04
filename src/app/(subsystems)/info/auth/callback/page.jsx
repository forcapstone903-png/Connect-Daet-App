// src/app/(subsystems)/info/auth/callback/page.jsx
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../utils/supabase';

export default function AuthCallbackPage() {
  const router = useRouter();

  useEffect(() => {
    const handleCallback = async () => {
      const { data, error } = await supabase.auth.getSession();
      
      if (error) {
        console.error('Auth callback error:', error);
        router.push('/info/auth/login?error=oauth_failed');
        return;
      }

      if (data?.session) {
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('user_type')
          .eq('id', data.session.user.id)
          .maybeSingle();

        if (profileError) {
          console.error('Profile lookup error:', profileError);
          router.push('/info/dashboard');
          return;
        }

        const isAdmin = profile?.user_type?.toString().trim().toLowerCase() === 'admin';
        const destination = isAdmin ? '/info/admin/dashboard' : '/info/dashboard';
        router.push(destination);
      } else {
        router.push('/info/auth/login');
      }
    };

    handleCallback();
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
    </div>
  );
}