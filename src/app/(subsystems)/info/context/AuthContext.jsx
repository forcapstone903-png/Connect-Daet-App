// src/app/(subsystems)/info/context/AuthContext.jsx
'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';

const AuthContext = createContext({});

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [profile, setProfile] = useState(null);
  const router = useRouter();

  useEffect(() => {
    if (!supabase) {
      console.error('Authentication service is not configured.');
      return undefined;
    }

    // Get initial session
    const initializeAuth = async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        const session = data.session;
        setSession(session);
        setUser(session?.user || null);
        
        if (session?.user) {
          await fetchProfile(session.user.id);
        }
      } catch (error) {
        console.error('Error initializing auth:', error);
      } finally {
        setLoading(false);
      }
    };

    initializeAuth();

    // Set up auth state change listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        setSession(session);
        setUser(session?.user || null);
        
        if (session?.user) {
          await fetchProfile(session.user.id);
        } else {
          setProfile(null);
        }
        
        setLoading(false);
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  async function fetchProfile(userId) {
    try {
      const { data, error, status } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        console.error('fetchProfile response:', { data, error: JSON.parse(JSON.stringify(error)), status });
      }

      if (error && status !== 406) throw error;

      if (data) {
        setProfile(data);
        return data;
      }

      const { data: authUser, error: userError } = await supabase.auth.getUser();
      if (userError) {
        console.error('fetchProfile fallback user error:', JSON.parse(JSON.stringify(userError)));
        setProfile(null);
        return null;
      }

      const fallbackProfile = {
        id: userId,
        full_name: authUser?.user_metadata?.full_name || authUser?.email || 'User',
        avatar_url: authUser?.user_metadata?.avatar_url || null,
        user_type: authUser?.user_metadata?.user_type || 'tourist'
      }

      setProfile(fallbackProfile);
      return fallbackProfile;
    } catch (error) {
      console.error('Error fetching profile:', JSON.parse(JSON.stringify(error || {})));
      setProfile(null);
      return null;
    }
  };

  const signIn = async (email, password, rememberMe = false) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: {
        persistSession: rememberMe
      }
    });

    if (error) throw error;

    const userId = data?.user?.id || data?.session?.user?.id;
    if (userId) {
      await fetchProfile(userId);
    }

    return data;
  };

 const signUp = async (email, password, userData) => {
  setLoading(true);
  try {
    const allowedUserTypes = ['tourist', 'artisan', 'operator'];
    const normalizedUserType = userData.userType?.toString().trim().toLowerCase();
    const userType = allowedUserTypes.includes(normalizedUserType) ? normalizedUserType : 'tourist';

    const metadata = {
      full_name: userData.fullName,
      user_type: userType,
      mobile_number: userData.mobileNumber || null
    };

    console.log('Attempting signup with:', { email, metadata });

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: metadata,
        emailRedirectTo: `${window.location.origin}/info/auth/verify-email`
      }
    });

    if (error) {
      console.error('Supabase signUp error details:', error);
      throw error;
    }

    return data;
  } catch (error) {
    console.error('Full signUp error:', error);
    throw error;
  } finally {
    setLoading(false);
  }
};

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    router.push('/info/auth/login');
  };

  const resetPassword = async (email) => {
    // Use Supabase-hosted password reset page by not providing a redirect URL
    const { data, error } = await supabase.auth.resetPasswordForEmail(email);
    if (error) throw error;
    return data;
  };

  const updatePassword = async (newPassword) => {
    const { data, error } = await supabase.auth.updateUser({
      password: newPassword
    });
    if (error) throw error;
    return data;
  };

  const updateProfile = async (updates) => {
    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', user.id)
      .select()
      .single();

    if (error) throw error;
    setProfile(data);
    return data;
  };

  const deactivateAccount = async () => {
    // Update account status
    const { error } = await supabase
      .from('info_user_accounts')
      .update({ account_status: 'deactivated' })
      .eq('user_id', user.id);

    if (error) throw error;
    
    // Sign out
    await signOut();
  };

  const deleteAccount = async () => {
    // Delete user via Supabase Admin API (requires backend)
    // For now, we'll update the status
    const { error } = await supabase
      .from('info_user_accounts')
      .update({ account_status: 'deactivated' })
      .eq('user_id', user.id);

    if (error) throw error;
    
    // Delete from auth (requires Supabase Admin API)
    // This is a placeholder - actual deletion needs server-side implementation
    await signOut();
  };

  const value = {
    user,
    session,
    profile,
    loading,
    signIn,
    signUp,
    signOut,
    resetPassword,
    updatePassword,
    updateProfile,
    deactivateAccount,
    deleteAccount,
    fetchProfile
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};