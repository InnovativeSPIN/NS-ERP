import React, { useState, useEffect } from 'react';
import { AdminLayout } from '@/pages/admin/executive/components/layout/AdminLayout';
import { apiFetch } from '@/lib/apiFetch';
import { 
  FileText, Activity, AlertTriangle, ShieldCheck, Clock, Download, 
  Search, Filter, SlidersHorizontal, User, RefreshCw, UserCheck, CalendarDays, BarChart2
} from 'lucide-react';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from 'recharts';
import { api, downloadCsv } from '@/hooks/useLiveData';
import { toast } from '@/components/ui/sonner';
import { useNavigate } from 'react-router-dom';
import ReportCentre, { ReportTab } from './components/ReportCentre';

export default function AuditAndReports() {
  const [activeTab, setActiveTab] = useState('audit-logs');
  const navigate = useNavigate();
  const [stats, setStats] = useState({
    totalLogs: 0, criticalActivities: 0, reportsGenerated: 0, pendingReviews: 0, complianceScore: 0,
    severityStats: { Critical: 0, High: 0, Medium: 0, Low: 0 },
    moduleStats: [] as { name: string; value: number }[],
    trend: [] as { name: string; value: number }[],
    topUsers: [] as { name: string; role: string; count: number }[],
    users: [] as string[],
    actions: [] as string[],
    modules: [] as string[],
    departments: [] as { id: number; name: string }[],
    reports: { pdf: 0, csv: 0, backups: 0, backupDownloads: 0 },
  });
  const [recentLogs, setRecentLogs] = useState<any[]>([]);

  const NO_FILTERS = { module: '', action: '', user_name: '', department: '', from: '', to: '', search: '' };
  const [filters, setFilters] = useState(NO_FILTERS); // what the controls show
  const [applied, setApplied] = useState(NO_FILTERS); // what the page is showing
  const set = (key: keyof typeof NO_FILTERS) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setFilters((f) => ({ ...f, [key]: e.target.value }));
  const [showAll, setShowAll] = useState(false);

  // the dates are whole days where the viewer is
  const query = (f: typeof NO_FILTERS, extra: Record<string, string> = {}) => {
    const params = new URLSearchParams(extra);
    for (const [key, value] of Object.entries(f)) {
      if (!value) continue;
      if (key === 'from') params.append(key, new Date(`${value}T00:00:00`).toISOString());
      else if (key === 'to') params.append(key, new Date(`${value}T23:59:59.999`).toISOString());
      else params.append(key, value);
    }
    return params.toString();
  };

  const fetchAuditData = async (f: typeof NO_FILTERS) => {
    try {
      const [statsBody, logsBody] = await Promise.all([
        api(`/executive/audit/stats?${query(f)}`),
        api(`/executive/audit/logs?${query(f, { limit: '8' })}`),
      ]);
      setStats(statsBody.data);
      setRecentLogs(logsBody.data);
      setApplied(f);
      setShowAll(false);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    fetchAuditData(NO_FILTERS);
  }, []);

  const handleFilter = () => {
    if (filters.from && filters.to && filters.from > filters.to) return toast.error('The "From" date is after the "To" date');
    fetchAuditData(filters);
  };

  // the latest 500 entries matching the filters the page is showing
  const loadAllLogs = async () => (await api(`/executive/audit/logs?${query(applied, { limit: '500' })}`)).data;
  const exportLogs = async () => {
    try {
      if (!downloadCsv('audit-logs.csv', await loadAllLogs())) toast.error('No log entries match the filters');
    } catch (err: any) {
      toast.error(err.message);
    }
  };
  const viewAll = async () => {
    try {
      setRecentLogs(await loadAllLogs());
      setShowAll(true);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleReset = () => {
    setFilters(NO_FILTERS);
    fetchAuditData(NO_FILTERS);
  };

  const COLORS = [
    { hex: '#3B82F6', tw: 'bg-blue-500' }, 
    { hex: '#8B5CF6', tw: 'bg-purple-500' }, 
    { hex: '#F59E0B', tw: 'bg-amber-500' }, 
    { hex: '#EF4444', tw: 'bg-red-500' }, 
    { hex: '#10B981', tw: 'bg-emerald-500' }, 
    { hex: '#6B7280', tw: 'bg-gray-500' }
  ];
  const SEVERITY_COLORS = {
    Low: '#10B981',
    Medium: '#F59E0B',
    High: '#EF4444',
    Critical: '#991B1B'
  };

  const trendData = stats.trend;

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-white border border-gray-200 p-2 shadow-sm rounded-md text-xs">
          <p className="font-bold">{label}</p>
          <p className="text-gray-700 font-medium">{`${payload[0].name} : ${payload[0].value}`}</p>
        </div>
      );
    }
    return null;
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-foreground">Audit & Reports</h1>
          <p className="text-muted-foreground">Monitor system activities, audits and view comprehensive audit reports.</p>
        </div>

        {/* Top Metric Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl bg-card p-5 shadow-sm border border-border flex flex-col justify-between">
            <div className="flex items-start justify-between mb-2 gap-2">
              <p className="text-sm font-semibold text-muted-foreground leading-tight">Total Audit Logs</p>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 shrink-0">
                <FileText className="w-5 h-5 text-primary" />
              </div>
            </div>
            <div>
              <p className="text-3xl font-bold text-foreground">{stats.totalLogs.toLocaleString()}</p>
            </div>
          </div>
          
          <div className="rounded-xl bg-card p-5 shadow-sm border border-border flex flex-col justify-between">
            <div className="flex items-start justify-between mb-2 gap-2">
              <p className="text-sm font-semibold text-muted-foreground leading-tight">Critical Activities</p>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-destructive/10 shrink-0">
                <AlertTriangle className="w-5 h-5 text-destructive" />
              </div>
            </div>
            <div>
              <p className="text-3xl font-bold text-foreground">{stats.criticalActivities.toLocaleString()}</p>
            </div>
          </div>

          <div className="rounded-xl bg-card p-5 shadow-sm border border-border flex flex-col justify-between">
            <div className="flex items-start justify-between mb-2 gap-2">
              <p className="text-sm font-semibold text-muted-foreground leading-tight">Reports Downloaded</p>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-success/10 shrink-0">
                <FileText className="w-5 h-5 text-success" />
              </div>
            </div>
            <div>
              <p className="text-3xl font-bold text-foreground">{stats.reportsGenerated}</p>
            </div>
          </div>

          <div className="rounded-xl bg-card p-5 shadow-sm border border-border flex flex-col justify-between">
            <div className="flex items-start justify-between mb-2 gap-2">
              <p className="text-sm font-semibold text-muted-foreground leading-tight">Pending Reviews</p>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-warning/10 shrink-0">
                <Clock className="w-5 h-5 text-warning" />
              </div>
            </div>
            <div>
              <p className="text-3xl font-bold text-foreground">{stats.pendingReviews}</p>
            </div>
          </div>

          <div className="rounded-xl bg-card p-5 shadow-sm border border-border flex flex-col justify-between">
            <div className="flex items-start justify-between mb-2 gap-2">
              <p className="text-sm font-semibold text-muted-foreground leading-tight">Compliance Score</p>
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-purple-500/10 shrink-0">
                <ShieldCheck className="w-5 h-5 text-purple-600" />
              </div>
            </div>
            <div>
              <p className="text-3xl font-bold text-foreground">{stats.complianceScore}%</p>
            </div>
          </div>
        </div>

        {/* Tabs Row */}
        <div className="flex border-b">
          {['Audit Logs', 'Reports', 'Scheduled Reports', 'Report Templates'].map(tab => (
            <button 
              key={tab}
              onClick={() => setActiveTab(tab.toLowerCase().replace(' ', '-'))}
              className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab.toLowerCase().replace(' ', '-')
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {activeTab !== 'audit-logs' ? <ReportCentre tab={activeTab as ReportTab} /> : (<>
        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-3 p-3 bg-white border rounded-xl shadow-sm">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
            <input 
              type="text" 
              placeholder="Search by user, action, module..." 
              className="w-full pl-9 pr-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500" 
              value={filters.search}
              onChange={set('search')}
              onKeyDown={(e) => e.key === 'Enter' && handleFilter()}
            />
          </div>
          {([
            ['module', 'Module', 'All Modules', stats.modules.map((v) => [v, v])],
            ['action', 'Action', 'All Actions', stats.actions.map((v) => [v, v])],
            ['user_name', 'User', 'All Users', stats.users.map((v) => [v, v])],
            ['department', 'Department', 'All Departments', stats.departments.map((d) => [String(d.id), d.name])],
          ] as [keyof typeof NO_FILTERS, string, string, string[][]][]).map(([key, label, all, options]) => (
            <select
              key={key}
              title={`Filter by ${label}`}
              className="px-3 py-2 text-sm border rounded-lg text-gray-600 bg-white min-w-[120px] max-w-[220px]"
              value={filters[key]}
              onChange={set(key)}
            >
              <option value="">{all}</option>
              {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          ))}
          {(['from', 'to'] as const).map((key) => (
            <label key={key} className="flex items-center gap-2 text-sm text-gray-600">
              {key === 'from' ? 'From' : 'To'}
              <input type="date" className="px-2 py-1.5 border rounded-lg bg-white" value={filters[key]} onChange={set(key)} />
            </label>
          ))}
          <button 
            onClick={handleFilter}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
          >
            <Filter className="w-4 h-4" /> Filter
          </button>
          <button 
            onClick={handleReset}
            className="px-4 py-2 bg-white text-gray-700 border rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors"
          >
            Reset
          </button>
          <button onClick={exportLogs} className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors ml-auto">
            <Download className="w-4 h-4" /> Export Logs
          </button>
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 [&>*]:min-w-0">
          {/* Trend Chart */}
          <div className="col-span-1 border rounded-xl bg-white p-4 shadow-sm flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-gray-800 text-sm">Audit Activity Trend</h3>
              <span className="text-xs text-gray-500">{trendData.length ? `${trendData[0].name} to ${trendData[trendData.length - 1].name}` : ''}</span>
            </div>
            <div className="h-[200px] w-full flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#6B7280' }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: '#6B7280' }} allowDecimals={false} tickFormatter={(val) => val >= 1000 ? `${(val/1000)}k` : val} />
                  <RechartsTooltip content={<CustomTooltip />} />
                  <Line type="monotone" dataKey="value" stroke="#3B82F6" strokeWidth={3} dot={{ r: 4, fill: '#3B82F6', strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Module Pie */}
          <div className="col-span-1 border rounded-xl bg-white p-4 shadow-sm flex flex-col">
            <h3 className="font-bold text-gray-800 text-sm mb-4">Activities by Module</h3>
            <div className="flex-1 flex items-center justify-between">
              <div className="h-[160px] w-[160px] relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stats.moduleStats}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={5}
                      dataKey="value"
                      stroke="none"
                    >
                      {stats.moduleStats.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length].hex} />
                      ))}
                    </Pie>
                    <RechartsTooltip content={<CustomTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-bold text-gray-800">{stats.totalLogs.toLocaleString()}</span>
                  <span className="text-[10px] font-medium text-gray-500">Total</span>
                </div>
              </div>
              <div className="flex-1 ml-4 space-y-2">
                {stats.moduleStats.map((entry, index) => {
                  const colorObj = COLORS[index % COLORS.length];
                  return (
                    <div key={`legend-${index}`} className="flex items-center gap-2">
                      <div className={`w-3 h-3 rounded-full ${colorObj.tw}`} />
                      <span className="text-sm font-medium text-gray-700">{entry.name}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Severity Pie */}
          <div className="col-span-1 border rounded-xl bg-white p-4 shadow-sm flex flex-col">
            <h3 className="font-bold text-gray-800 text-sm mb-4">Activities by Severity</h3>
            <div className="flex-1 flex items-center justify-between">
              <div className="h-[160px] w-[160px] relative">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={[
                      { name: 'Critical', value: stats.severityStats.Critical },
                      { name: 'High', value: stats.severityStats.High },
                      { name: 'Medium', value: stats.severityStats.Medium },
                      { name: 'Low', value: stats.severityStats.Low }
                    ]} cx="50%" cy="50%" innerRadius={50} outerRadius={70} paddingAngle={2} dataKey="value">
                      <Cell fill={SEVERITY_COLORS.Critical} />
                      <Cell fill={SEVERITY_COLORS.High} />
                      <Cell fill={SEVERITY_COLORS.Medium} />
                      <Cell fill={SEVERITY_COLORS.Low} />
                    </Pie>
                    <RechartsTooltip content={<CustomTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xl font-bold text-gray-800">{stats.totalLogs.toLocaleString()}</span>
                  <span className="text-[10px] font-medium text-gray-500">Total</span>
                </div>
              </div>
              <div className="flex-1 ml-4 space-y-2">
                {[
                  { name: 'Critical', value: stats.severityStats.Critical, twBg: 'bg-red-800' },
                  { name: 'High', value: stats.severityStats.High, twBg: 'bg-red-500' },
                  { name: 'Medium', value: stats.severityStats.Medium, twBg: 'bg-amber-500' },
                  { name: 'Low', value: stats.severityStats.Low, twBg: 'bg-emerald-500' }
                ].map((m, i) => (
                  <div key={i} className="flex justify-between items-center text-xs">
                    <div className="flex items-center">
                      <div className={`w-2 h-2 rounded-full mr-2 ${m.twBg}`}></div>
                      <span className="text-gray-600">{m.name}</span>
                    </div>
                    <span className="font-medium text-gray-800 whitespace-nowrap ml-2">{((m.value / (stats.totalLogs || 1)) * 100).toFixed(1)}% <span className="text-gray-400 font-normal ml-1">({m.value.toLocaleString()})</span></span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Tables Row 1 */}
        <div className="space-y-4">
          {/* Recent Audit Logs Table */}
          <div className="min-w-0 border rounded-xl bg-white p-4 shadow-sm">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-gray-800 text-sm">Recent Audit Logs</h3>
              <button type="button" onClick={viewAll} className="text-xs text-blue-600 font-medium hover:underline">View All</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs [&_th]:pr-2 [&_td]:pr-2 [&_th]:whitespace-nowrap">
                <thead>
                  <tr className="border-b border-gray-100 text-gray-500">
                    <th className="pb-2 font-medium">#</th>
                    <th className="pb-2 font-medium">Date & Time</th>
                    <th className="pb-2 font-medium">User</th>
                    <th className="pb-2 font-medium">Role</th>
                    <th className="pb-2 font-medium">Module</th>
                    <th className="pb-2 font-medium">Action</th>
                    <th className="pb-2 font-medium">Details</th>
                    <th className="pb-2 font-medium">IP Address</th>
                    <th className="pb-2 font-medium">Severity</th>
                  </tr>
                </thead>
                <tbody>
                  {recentLogs.slice(0, showAll ? 500 : 8).map((log: any, idx: number) => (
                    <tr key={log.id} className="border-b border-gray-50 hover:bg-gray-50">
                      <td className="py-2.5 text-gray-900 font-medium">{idx + 1}</td>
                      <td className="py-2.5 text-gray-600 whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' })}
                        <span className="block text-gray-400">{new Date(log.timestamp).toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' })}</span>
                      </td>
                      <td className="py-2.5 text-gray-900 break-all min-w-[120px]">{log.user_name}</td>
                      <td className="py-2.5 text-gray-600 whitespace-nowrap">{log.role}</td>
                      <td className="py-2.5 text-gray-600 whitespace-nowrap">{log.module}</td>
                      <td className="py-2.5 text-gray-600 whitespace-nowrap">{log.action}</td>
                      <td className="py-2.5 text-gray-600 max-w-[140px] 2xl:max-w-[320px] truncate" title={log.details}>{log.details}</td>
                      <td className="py-2.5 text-gray-600 whitespace-nowrap">{log.ip_address}</td>
                      <td className="py-2.5">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold bg-opacity-10
                          ${log.severity === 'Low' ? 'text-green-600 bg-green-100' : ''}
                          ${log.severity === 'Medium' ? 'text-yellow-600 bg-yellow-100' : ''}
                          ${log.severity === 'High' ? 'text-orange-500 bg-orange-100' : ''}
                          ${log.severity === 'Critical' ? 'text-red-600 bg-red-100' : ''}
                        `}>
                          {log.severity}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 text-center">
              <button onClick={viewAll} className="text-xs text-blue-600 font-medium hover:underline flex items-center justify-center w-full">View All Audit Logs →</button>
            </div>
          </div>
        </div>

        {/* Tables Row 2 */}
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Top Users */}
          <div className="min-w-0 border rounded-xl bg-white p-4 shadow-sm">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-gray-800 text-sm">Top Users by Activities</h3>
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-100 text-gray-500">
                  <th className="pb-2 pr-2 font-medium w-6">#</th>
                  <th className="pb-2 pr-2 font-medium">User</th>
                  <th className="pb-2 font-medium text-right">Activities</th>
                </tr>
              </thead>
              <tbody>
                {stats.topUsers.map((u, i) => (
                  <tr key={i} className="border-b border-gray-50 last:border-0">
                    <td className="py-2.5 pr-2 text-gray-900 font-medium align-top">{i+1}</td>
                    <td className="py-2.5 pr-2 text-gray-900 break-all">
                      {u.name}
                      {u.role && <span className="block text-gray-500">{u.role}</span>}
                    </td>
                    <td className="py-2.5 text-right font-medium text-gray-900 align-top">{u.count.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Reports Summary */}
          <div className="min-w-0 border rounded-xl bg-white p-4 shadow-sm">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-gray-800 text-sm">Reports Summary</h3>
            </div>
            <div className="space-y-4 mt-2">
              {[
                { label: 'PDF reports downloaded', value: stats.reports.pdf, icon: <FileText className="w-4 h-4 text-blue-500"/>, bg: 'bg-blue-50' },
                { label: 'CSV files exported', value: stats.reports.csv, icon: <Download className="w-4 h-4 text-orange-500"/>, bg: 'bg-orange-50' },
                { label: 'Backups created', value: stats.reports.backups, icon: <ShieldCheck className="w-4 h-4 text-blue-500"/>, bg: 'bg-blue-50' },
                { label: 'Backups downloaded', value: stats.reports.backupDownloads, icon: <Download className="w-4 h-4 text-red-500"/>, bg: 'bg-red-50' },
              ].map((r) => (
                <div key={r.label} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg ${r.bg} flex items-center justify-center`}>
                      {r.icon}
                    </div>
                    <span className="text-xs font-semibold text-gray-700">{r.label}</span>
                  </div>
                  <span className="text-sm font-bold text-gray-900">{r.value.toLocaleString()}</span>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs text-gray-500">Follows the date, department and user filters. Report downloads are counted from 3 Dec 2026.</p>
          </div>

          {/* Quick Actions */}
          <div className="min-w-0 border rounded-xl bg-white p-4 shadow-sm flex flex-col">
            <h3 className="font-bold text-gray-800 text-sm mb-4">Quick Actions</h3>
            <div className="flex flex-col gap-3 flex-1">
              {[
                { label: 'Generate Report', run: () => setActiveTab('reports'), icon: <FileText className="w-4 h-4 text-blue-600"/>, bg: 'bg-blue-50' },
                { label: 'Export Audit Logs', run: exportLogs, icon: <Download className="w-4 h-4 text-emerald-600"/>, bg: 'bg-emerald-50' },
                { label: 'Schedule New Report', run: () => setActiveTab('scheduled-reports'), icon: <CalendarDays className="w-4 h-4 text-purple-600"/>, bg: 'bg-purple-50' },
                { label: 'Backup & Security Settings', run: () => navigate('/admin/executive/backup-security'), icon: <UserCheck className="w-4 h-4 text-rose-600"/>, bg: 'bg-rose-50' },
              ].map((a) => (
                <button key={a.label} type="button" onClick={a.run} className="flex items-center gap-3 px-3 py-2.5 rounded-lg border bg-white shadow-sm hover:shadow-md hover:border-gray-300 transition-all text-left group">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${a.bg} group-hover:scale-110 transition-transform`}>
                    {a.icon}
                  </div>
                  <span className="text-xs font-semibold text-gray-700 leading-tight">{a.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        </>)}

        <p className="text-xs text-gray-500 mt-4 pb-8 flex items-center">
          <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-blue-500" />
          Audit logs are immutable and securely stored as per institutional policy.
        </p>
      </div>
    </AdminLayout>
  );
}
