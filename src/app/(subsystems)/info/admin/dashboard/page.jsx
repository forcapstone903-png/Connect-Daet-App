// src/app/(subsystems)/info/admin/page.jsx
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../utils/supabase';
import {
  MapPinIcon,
  CalendarIcon,
  UsersIcon,
  ChatBubbleLeftIcon,
  ExclamationTriangleIcon,
  BellIcon,
  PlusIcon,
  ChartBarIcon,
  ClockIcon,
  CheckCircleIcon,
  XCircleIcon
} from '@heroicons/react/24/outline';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts';

export default function AdminDashboard() {
  const { user, profile, loading } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState({
    attractions: 0,
    events: 0,
    users: 0,
    feedback: 0,
    complaints: 0,
    pendingApprovals: 0
  });
  const [recentActivity, setRecentActivity] = useState([]);
  const [popularAttractions, setPopularAttractions] = useState([]);
  const [visitorStats, setVisitorStats] = useState([]);
  const [feedbackTrends, setFeedbackTrends] = useState([]);
  const [systemStatus, setSystemStatus] = useState({
    database: 'online',
    storage: 'online',
    auth: 'online',
    realtime: 'online'
  });
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [currentDate, setCurrentDate] = useState('');

  useEffect(() => {
    // Redirect if not authenticated or not admin
    if (!loading && (!user || profile?.user_type !== 'admin')) {
      router.push('/info/auth/login');
    }
  }, [user, profile, loading, router]);

  useEffect(() => {
    // Set current date/time
    const updateDateTime = () => {
      const now = new Date();
      setCurrentDate(now.toLocaleString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }));
    };
    updateDateTime();
    const interval = setInterval(updateDateTime, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const isAdmin = profile?.user_type?.toString().trim().toLowerCase() === 'admin';
    if (user && isAdmin) {
      fetchDashboardData();
    }
  }, [user, profile]);

  const fetchDashboardData = async () => {
    try {
      // Fetch stats
      const [
        { count: attractions },
        { count: events },
        { count: users },
        { count: feedback },
        { count: complaints },
        { count: pendingApprovals }
      ] = await Promise.all([
        supabase.from('info_attractions').select('*', { count: 'exact', head: true }),
        supabase.from('info_events').select('*', { count: 'exact', head: true }),
        supabase.from('profiles').select('*', { count: 'exact', head: true }),
        supabase.from('info_feedback').select('*', { count: 'exact', head: true }).eq('type', 'feedback'),
        supabase.from('info_feedback').select('*', { count: 'exact', head: true }).eq('type', 'complaint'),
        supabase.from('info_moderation_queue').select('*', { count: 'exact', head: true }).eq('status', 'pending')
      ]);

      setStats({
        attractions,
        events,
        users,
        feedback,
        complaints,
        pendingApprovals
      });

      // Fetch recent activity
      const { data: activity } = await supabase
        .from('info_user_activities')
        .select(`
          *,
          profiles:user_id (
            full_name,
            avatar_url
          )
        `)
        .order('created_at', { ascending: false })
        .limit(10);

      setRecentActivity(activity || []);

      // Fetch popular attractions
      const { data: attractionsData } = await supabase
        .from('info_attractions')
        .select('name, view_count, total_likes, average_rating')
        .eq('is_published', true)
        .order('view_count', { ascending: false })
        .limit(10);

      setPopularAttractions(attractionsData || []);

      // Generate visitor stats (mock data for demo)
      const visitorData = [];
      const now = new Date();
      for (let i = 6; i >= 0; i--) {
        const date = new Date(now);
        date.setDate(date.getDate() - i);
        visitorData.push({
          date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          visitors: Math.floor(Math.random() * 200) + 50,
          newUsers: Math.floor(Math.random() * 30) + 5
        });
      }
      setVisitorStats(visitorData);

      // Fetch feedback trends
      const { data: feedbackData } = await supabase
        .from('info_feedback')
        .select('rating, type, status')
        .limit(100);

      if (feedbackData) {
        const ratings = feedbackData.filter(f => f.rating).map(f => f.rating);
        const avgRating = ratings.length > 0 
          ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)
          : 0;

        setFeedbackTrends([
          { name: 'Excellent', value: ratings.filter(r => r >= 4).length },
          { name: 'Good', value: ratings.filter(r => r === 3).length },
          { name: 'Fair', value: ratings.filter(r => r === 2).length },
          { name: 'Poor', value: ratings.filter(r => r <= 1).length }
        ]);
      }

      // Fetch notifications
      const { data: notifData } = await supabase
        .from('info_notifications')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_read', false)
        .order('created_at', { ascending: false })
        .limit(5);

      setNotifications(notifData || []);

    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    }
  };

  const COLORS = ['#10B981', '#FBBF24', '#F59E0B', '#EF4444'];

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  const isAdmin = profile?.user_type?.toString().trim().toLowerCase() === 'admin';

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-red-600">Access Denied</h1>
          <p className="mt-2 text-slate-600">You do not have permission to access the admin dashboard.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header with Welcome Message */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500 mt-1">
            Welcome back, {profile?.full_name || 'Admin'}! {currentDate}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {/* Notification Bell */}
          <div className="relative">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative p-2 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <BellIcon className="h-6 w-6 text-slate-600" />
              {notifications.length > 0 && (
                <span className="absolute top-0 right-0 h-5 w-5 rounded-full bg-red-500 text-xs text-white flex items-center justify-center">
                  {notifications.length}
                </span>
              )}
            </button>

            {/* Notification Dropdown */}
            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-lg shadow-lg border border-slate-200 z-50">
                <div className="p-3 border-b border-slate-200">
                  <h3 className="font-semibold text-slate-900">Notifications</h3>
                </div>
                <div className="max-h-72 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="p-4 text-sm text-slate-500 text-center">No new notifications</p>
                  ) : (
                    notifications.map((notif) => (
                      <div key={notif.id} className="p-3 hover:bg-slate-50 border-b border-slate-100 last:border-0">
                        <p className="text-sm font-medium text-slate-900">{notif.title}</p>
                        <p className="text-xs text-slate-500">{notif.content}</p>
                        <span className="text-xs text-slate-400">
                          {new Date(notif.created_at).toLocaleDateString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Quick Action Buttons */}
          <div className="flex gap-2">
            <Link
              href="/info/admin/attractions/new"
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 transition-colors"
            >
              <PlusIcon className="h-4 w-4" />
              Add Attraction
            </Link>
            <Link
              href="/info/admin/events/new"
              className="inline-flex items-center gap-1 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 transition-colors"
            >
              <PlusIcon className="h-4 w-4" />
              Add Event
            </Link>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500">Attractions</p>
              <p className="text-2xl font-bold text-slate-900">{stats.attractions}</p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-blue-100 flex items-center justify-center">
              <MapPinIcon className="h-5 w-5 text-blue-600" />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500">Events</p>
              <p className="text-2xl font-bold text-slate-900">{stats.events}</p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-green-100 flex items-center justify-center">
              <CalendarIcon className="h-5 w-5 text-green-600" />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500">Users</p>
              <p className="text-2xl font-bold text-slate-900">{stats.users}</p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-purple-100 flex items-center justify-center">
              <UsersIcon className="h-5 w-5 text-purple-600" />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500">Feedback</p>
              <p className="text-2xl font-bold text-slate-900">{stats.feedback}</p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-yellow-100 flex items-center justify-center">
              <ChatBubbleLeftIcon className="h-5 w-5 text-yellow-600" />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500">Complaints</p>
              <p className="text-2xl font-bold text-slate-900">{stats.complaints}</p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-red-100 flex items-center justify-center">
              <ExclamationTriangleIcon className="h-5 w-5 text-red-600" />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-500">Pending</p>
              <p className="text-2xl font-bold text-slate-900">{stats.pendingApprovals}</p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-orange-100 flex items-center justify-center">
              <ClockIcon className="h-5 w-5 text-orange-600" />
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Popular Attractions Chart */}
        <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">Popular Attractions</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={popularAttractions.slice(0, 5)}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis />
                <Tooltip />
                <Bar dataKey="view_count" fill="#3B82F6" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Visitor Statistics */}
        <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">Visitor Trends</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={visitorStats}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="visitors" stroke="#3B82F6" name="Visitors" />
                <Line type="monotone" dataKey="newUsers" stroke="#10B981" name="New Users" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Feedback Trends and Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Feedback Trends */}
        <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">Feedback Trends</h3>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={feedbackTrends}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {feedbackTrends.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* System Status */}
        <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">System Status</h3>
          <div className="space-y-3">
            {Object.entries(systemStatus).map(([service, status]) => (
              <div key={service} className="flex items-center justify-between">
                <span className="text-sm capitalize text-slate-600">{service}</span>
                <div className="flex items-center gap-2">
                  <span className={`text-sm font-medium ${status === 'online' ? 'text-green-600' : 'text-red-600'}`}>
                    {status === 'online' ? 'Online' : 'Offline'}
                  </span>
                  {status === 'online' ? (
                    <CheckCircleIcon className="h-5 w-5 text-green-600" />
                  ) : (
                    <XCircleIcon className="h-5 w-5 text-red-600" />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Activity */}
        <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">Recent Activity</h3>
          <div className="space-y-3 max-h-48 overflow-y-auto">
            {recentActivity.length === 0 ? (
              <p className="text-sm text-slate-500">No recent activity</p>
            ) : (
              recentActivity.map((activity) => (
                <div key={activity.id} className="flex items-center gap-2 text-sm">
                  <div className="h-6 w-6 rounded-full bg-linear-to-br from-blue-500 to-purple-500 flex items-center justify-center text-white text-xs font-semibold">
                    {activity.profiles?.full_name?.[0] || 'U'}
                  </div>
                  <span className="text-slate-700">
                    <span className="font-medium">{activity.profiles?.full_name || 'User'}</span>
                    {' '}{activity.activity_type} {activity.entity_type}
                  </span>
                  <span className="ml-auto text-xs text-slate-400">
                    {new Date(activity.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-200">
        <h3 className="text-sm font-semibold text-slate-900 mb-4">Quick Actions</h3>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/info/admin/attractions/new"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 transition-colors"
          >
            <PlusIcon className="h-4 w-4" />
            New Attraction
          </Link>
          <Link
            href="/info/admin/events/new"
            className="inline-flex items-center gap-2 rounded-lg bg-green-50 px-4 py-2 text-sm font-medium text-green-700 hover:bg-green-100 transition-colors"
          >
            <PlusIcon className="h-4 w-4" />
            New Event
          </Link>
          <Link
            href="/info/admin/announcements/new"
            className="inline-flex items-center gap-2 rounded-lg bg-yellow-50 px-4 py-2 text-sm font-medium text-yellow-700 hover:bg-yellow-100 transition-colors"
          >
            <PlusIcon className="h-4 w-4" />
            Post Announcement
          </Link>
          <Link
            href="/info/admin/moderation"
            className="inline-flex items-center gap-2 rounded-lg bg-orange-50 px-4 py-2 text-sm font-medium text-orange-700 hover:bg-orange-100 transition-colors"
          >
            <ClockIcon className="h-4 w-4" />
            Review Content
          </Link>
          <Link
            href="/info/admin/reports"
            className="inline-flex items-center gap-2 rounded-lg bg-purple-50 px-4 py-2 text-sm font-medium text-purple-700 hover:bg-purple-100 transition-colors"
          >
            <ChartBarIcon className="h-4 w-4" />
            View Reports
          </Link>
        </div>
      </div>
    </div>
  );
}