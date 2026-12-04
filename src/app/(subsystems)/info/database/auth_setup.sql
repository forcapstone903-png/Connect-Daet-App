-- src/database/auth_setup.sql

-- Create function to handle new user creation
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert into profiles
  INSERT INTO public.profiles (id, full_name, user_type, avatar_url)
  VALUES (
    NEW.id,
    NEW.raw_user_meta_data->>'full_name',
    COALESCE(NEW.raw_user_meta_data->>'user_type', 'tourist'),
    NEW.raw_user_meta_data->>'avatar_url'
  );
  
  -- Insert into user accounts
  INSERT INTO public.info_user_accounts (
    user_id,
    email,
    mobile_number,
    is_email_verified,
    account_status,
    password_hash
  ) VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data->>'mobile_number',
    false,
    'active'
    , 'managed_by_supabase'
  );
  
  -- Insert notification preferences
  INSERT INTO public.info_notification_preferences (user_id)
  VALUES (NEW.id);
  
  -- Initialize streak tracking
  INSERT INTO public.info_user_streaks (user_id)
  VALUES (NEW.id);
  
  -- Initialize leaderboard
  INSERT INTO public.info_leaderboard (user_id)
  VALUES (NEW.id);
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for new user
CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();