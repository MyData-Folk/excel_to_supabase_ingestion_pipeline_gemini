
import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  Upload,
  Database,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  Settings,
  Hotel as HotelIcon,
  RefreshCcw,
  Clock,
  ArrowRight,
  ShieldAlert,
  Eye,
  Key,
  Globe,
  LayoutDashboard,
  Settings as Settings2,
  FileText
} from 'lucide-react';
import { ImportTemplate, IngestSummary, ImportRun } from './types';
import HotelManager from './src/components/HotelManager';
import LogViewer from './src/components/LogViewer';

const TEMPLATES: { id: ImportTemplate | 'settings'; label: string; icon: any; color: string }[] = [
  { id: 'planning', label: 'Hotel Planning (Tarifs & Dispo)', icon: Clock, color: 'bg-emerald-500' },
  { id: 'booking_lowest', label: 'Booking.com Market Insight', icon: BarChart3, color: 'bg-blue-500' },
  { id: 'booking_export', label: 'Booking Export (Reservations)', icon: FileSpreadsheet, color: 'bg-indigo-500' },
  { id: 'events', label: 'Events Calendar', icon: Settings, color: 'bg-amber-500' },
  { id: 'settings', label: 'Paramètres Supabase', icon: Globe, color: 'bg-slate-700' },
];

export default function App() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [template, setTemplate] = useState<ImportTemplate | 'settings'>('planning');
  const [hotelId, setHotelId] = useState('H2258');
  const [hotelName, setHotelName] = useState('Folkestone Opéra');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDryRun, setIsDryRun] = useState(false);
  const [lastResult, setLastResult] = useState<IngestSummary | null>(null);
  const [history, setHistory] = useState<ImportRun[]>([]);

  // Supabase Config State
  const [supabaseUrl, setSupabaseUrl] = useState('');
  const [supabaseKey, setSupabaseKey] = useState('');
  const [recentUser, setRecentUser] = useState('');
  const [isDbLive, setIsDbLive] = useState(false);
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionTestResult, setConnectionTestResult] = useState<{ ok: boolean; error?: string } | null>(null);

  const [hotels, setHotels] = useState<{ id: number; hotel_id: string; hotel_name: string }[]>([]);
  const [selectedHotelId, setSelectedHotelId] = useState<string>('');
  const [view, setView] = useState<'ingest' | 'hotels' | 'logs' | 'settings'>('ingest');

  // API base URL - using relative paths (proxied in dev, same origin in prod)
  const API_BASE = '';

  useEffect(() => {
    // Load settings status from backend
    fetch(`${API_BASE}/api/settings/status`)
      .then(res => res.json())
      .then(data => {
        if (data.configured) {
          setSupabaseUrl(data.supabase_url || '');
          setRecentUser(data.recent_user || '');
          setIsDbLive(data.can_connect);
          if (data.can_connect) {
            fetchHotels();
          }
        }
      })
      .catch(err => console.error('Failed to load settings status:', err));
  }, []);

  const fetchHotels = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/hotels`);
      const data = await res.json();
      if (Array.isArray(data)) {
        setHotels(data);
      }
    } catch (err) {
      console.error('Failed to fetch hotels:', err);
    }
  };

  const saveConfig = async () => {
    if (!supabaseUrl || !supabaseKey) {
      alert('Please enter both Supabase URL and Service Role Key');
      return;
    }

    try {
      const response = await fetch(`${API_BASE}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supabase_url: supabaseUrl,
          supabase_service_role_key: supabaseKey,
          recent_user: recentUser
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to save settings');
      }

      // Clear the key input for security
      setSupabaseKey('');
      setIsDbLive(true);
      alert('✅ Configuration enregistrée avec succès. La clé est stockée de manière sécurisée sur le serveur.');
    } catch (error: any) {
      alert(`❌ Erreur: ${error.message}`);
    }
  };

  const testConnection = async () => {
    setIsTestingConnection(true);
    setConnectionTestResult(null);

    try {
      const response = await fetch(`${API_BASE}/api/settings/test`, {
        method: 'POST'
      });

      const data = await response.json();
      setConnectionTestResult(data);

      if (data.ok) {
        setIsDbLive(true);
      }
    } catch (error: any) {
      setConnectionTestResult({ ok: false, error: error.message });
    } finally {
      setIsTestingConnection(false);
    }
  };

  const handleHotelSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const internalCode = e.target.value;
    setSelectedHotelId(internalCode);

    if (internalCode === 'new') {
      setHotelId('');
      setHotelName('');
    } else {
      const selected = hotels.find(h => h.hotel_id === internalCode);
      if (selected) {
        setHotelId(selected.hotel_id);
        setHotelName(selected.hotel_name);
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const runIngest = async () => {
    if (!selectedFile || template === 'settings') return;
    setIsProcessing(true);
    setLastResult(null);

    const startAt = new Date().toISOString();

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('template', template);
      formData.append('hotel_id', hotelId);
      formData.append('hotel_name', hotelName);
      formData.append('is_dry_run', isDryRun.toString());

      const response = await fetch(`${API_BASE}/api/ingest`, {
        method: 'POST',
        body: formData
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Ingestion failed');
      }

      setLastResult(result);

      const newRun: ImportRun = {
        hotel_fk: hotelId,
        source_file_name: selectedFile.name,
        template: template as ImportTemplate,
        started_at: startAt,
        status: result.errors.length > 0 ? 'failed' : 'success',
        is_dry_run: isDryRun,
        meta: { summary: result }
      };
      setHistory(prev => [newRun, ...prev]);
    } catch (err: any) {
      setHistory(prev => [{
        hotel_fk: hotelId,
        source_file_name: selectedFile.name,
        template: template as ImportTemplate,
        started_at: startAt,
        status: 'failed',
        error_message: err.message,
        meta: { summary: { rowsInserted: 0, rowsSkipped: 0, coercedValues: 0, errors: [err.message], warnings: [] } }
      }, ...prev]);
      console.error("Pipeline Failure", err);
      alert(`❌ Erreur: ${err.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const activeTemplate = TEMPLATES.find(t => t.id === template) || TEMPLATES[0];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row font-sans text-slate-900 overflow-x-hidden">
      {/* Sidebar */}
      <aside className="w-full lg:w-80 bg-gradient-to-b from-slate-900 to-slate-950 text-white p-6 flex flex-col gap-8 sticky top-0 h-auto lg:h-screen z-20 border-r border-slate-800 shadow-2xl shadow-slate-900/50">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-600 rounded-lg shadow-lg shadow-blue-900/50">
            <Database className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-lg tracking-tight">EXCEL-SUPABASE</h1>
            <p className="text-[10px] text-blue-400 font-black uppercase tracking-widest">Revenue Management ETL</p>
          </div>
        </div>

        <nav className="flex flex-col gap-2">
          <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] px-2 mb-3">Protocoles ETL</p>
          {TEMPLATES.filter(t => t.id !== 'settings').map(t => (
            <button
              key={t.id}
              onClick={() => { setTemplate(t.id as ImportTemplate); setView('ingest'); }}
              className={`flex items-center gap-3 p-3.5 rounded-xl transition-all duration-300 ${(view === 'ingest' && template === t.id) ? 'bg-white/10 text-white shadow-inner' : 'hover:bg-white/5 text-slate-400'}`}
            >
              <div className={`p-2 rounded-lg ${(view === 'ingest' && template === t.id) ? t.color : 'bg-slate-800'}`}>
                <t.icon className="w-4 h-4 text-white" />
              </div>
              <span className="font-bold text-xs tracking-tight">{t.label}</span>
            </button>
          ))}

          <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] px-2 mb-3 mt-6">Administration</p>
          <button
            onClick={() => setView('hotels')}
            className={`flex items-center gap-3 p-3.5 rounded-xl transition-all duration-300 ${view === 'hotels' ? 'bg-white/10 text-white shadow-inner' : 'hover:bg-white/5 text-slate-400'}`}
          >
            <div className={`p-2 rounded-lg ${view === 'hotels' ? 'bg-blue-600' : 'bg-slate-800'}`}>
              <HotelIcon className="w-4 h-4 text-white" />
            </div>
            <span className="font-bold text-xs tracking-tight">Gestion Hôtels</span>
          </button>

          <button
            onClick={() => setView('logs')}
            className={`flex items-center gap-3 p-3.5 rounded-xl transition-all duration-300 ${view === 'logs' ? 'bg-white/10 text-white shadow-inner' : 'hover:bg-white/5 text-slate-400'}`}
          >
            <div className={`p-2 rounded-lg ${view === 'logs' ? 'bg-slate-700' : 'bg-slate-800'}`}>
              <Clock className="w-4 h-4 text-white" />
            </div>
            <span className="font-bold text-xs tracking-tight">Logs Système</span>
          </button>

          <button
            onClick={() => setView('settings')}
            className={`flex items-center gap-3 p-3.5 rounded-xl transition-all duration-300 ${view === 'settings' ? 'bg-white/10 text-white shadow-inner' : 'hover:bg-white/5 text-slate-400'}`}
          >
            <div className={`p-2 rounded-lg ${view === 'settings' ? 'bg-slate-700' : 'bg-slate-800'}`}>
              <Globe className="w-4 h-4 text-white" />
            </div>
            <span className="font-bold text-xs tracking-tight">Paramètres</span>
          </button>
        </nav>

        <div className="mt-auto pt-6 border-t border-slate-800 flex flex-col gap-4">
          <div className={`p-4 rounded-2xl border transition-colors ${isDbLive ? 'bg-green-500/10 border-green-500/30' : 'bg-slate-800/50 border-slate-800'}`}>
            <div className="flex items-center gap-2 mb-3">
              <Globe className={`w-4 h-4 ${isDbLive ? 'text-green-400' : 'text-slate-500'}`} />
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Connectivité DB</span>
            </div>
            <p className={`text-xs font-black ${isDbLive ? 'text-green-400' : 'text-slate-400'}`}>
              {isDbLive ? 'DATABASE LIVE' : 'MODE SIMULATION (MOCK)'}
            </p>
          </div>
          <div className="p-4 bg-slate-800/50 rounded-2xl border border-slate-800">
            <div className="flex items-center gap-2 mb-3">
              <HotelIcon className="w-4 h-4 text-blue-400" />
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Propriété Active</span>
            </div>
            <p className="text-sm font-black truncate">{hotelName || 'Non défini'}</p>
            <p className="text-[10px] text-slate-500 font-mono mt-1">{hotelId || 'Aucun ID'}</p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-6 lg:p-12 overflow-y-auto bg-[#F8FAFC]">
        <header className="mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-100 mb-4">
            <div className={`w-2 h-2 rounded-full ${isDbLive ? 'bg-green-500' : 'bg-blue-500'} animate-pulse`} />
            <span className="text-[10px] font-bold text-blue-700 uppercase tracking-widest">
              {view === 'ingest' ? (isDbLive ? 'Production Environment' : 'Sandbox Environment') :
                view === 'hotels' ? 'Hotel Management Console' :
                  view === 'logs' ? 'System Audit Explorer' : 'Security Settings'}
            </span>
          </div>
          <h2 className="text-4xl font-black text-slate-900 mb-3 tracking-tight">
            {view === 'ingest' ? 'Data Ingestion Engine' :
              view === 'hotels' ? 'Propriétés Hôtelières' :
                view === 'logs' ? 'Logs & Télémétrie' : 'Configuration'}
          </h2>
          <p className="text-slate-500 max-w-xl text-lg leading-relaxed">
            {view === 'ingest' ? 'Secure normalization pipeline for production Excel files. Zero-error ingestion with automated numeric cleaning and status auditing.' :
              view === 'hotels' ? 'Gérez la liste de vos propriétés connectées au client Supabase.' :
                view === 'logs' ? 'Consultez l\'historique détaillé des événements système et des erreurs d\'ingestion.' : 'Configurez votre connexion Supabase de manière sécurisée.'}
          </p>
        </header>

        {view === 'hotels' ? (
          <HotelManager onUpdate={fetchHotels} />
        ) : view === 'logs' ? (
          <LogViewer />
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-10">
            {/* Workspace */}
            <div className="xl:col-span-12 lg:xl:col-span-5 flex flex-col gap-8">
              {view === 'settings' ? (
                <section className="bg-white p-8 rounded-3xl border border-slate-200 shadow-xl shadow-slate-200/50 relative overflow-hidden">
                  <h3 className="text-xl font-black text-slate-800 mb-8 flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-slate-700">
                      <Globe className="w-5 h-5 text-white" />
                    </div>
                    Paramètres Supabase
                  </h3>

                  <div className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Supabase URL</label>
                      <div className="relative group">
                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300">
                          <Globe className="w-4 h-4" />
                        </div>
                        <input
                          type="text"
                          placeholder="https://yourproject.supabase.co"
                          value={supabaseUrl}
                          onChange={e => setSupabaseUrl(e.target.value)}
                          className="w-full bg-slate-50 border-2 border-slate-100 rounded-xl pl-12 pr-4 py-3 text-sm font-bold focus:border-slate-500 focus:bg-white outline-none transition-all"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Utilisateur / Nom</label>
                      <div className="relative group">
                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300">
                          <HotelIcon className="w-4 h-4" />
                        </div>
                        <input
                          type="text"
                          placeholder="Votre nom ou identifiant"
                          value={recentUser}
                          onChange={e => setRecentUser(e.target.value)}
                          className="w-full bg-slate-50 border-2 border-slate-100 rounded-xl pl-12 pr-4 py-3 text-sm font-bold focus:border-slate-500 focus:bg-white outline-none transition-all"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Service Role Key</label>
                      <div className="relative group">
                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-300">
                          <Key className="w-4 h-4" />
                        </div>
                        <input
                          type="password"
                          placeholder="eyJhbGciOiJIUzI1NiIsInR..."
                          value={supabaseKey}
                          onChange={e => setSupabaseKey(e.target.value)}
                          className="w-full bg-slate-50 border-2 border-slate-100 rounded-xl pl-12 pr-4 py-3 text-sm font-bold focus:border-slate-500 focus:bg-white outline-none transition-all"
                        />
                      </div>
                    </div>

                    <button
                      onClick={saveConfig}
                      className="w-full py-5 rounded-2xl font-black text-sm tracking-widest uppercase flex items-center justify-center gap-3 transition-all bg-slate-900 text-white hover:bg-black active:scale-[0.98] shadow-2xl shadow-slate-900/20"
                    >
                      Mettre à jour la connexion
                    </button>

                    <button
                      onClick={testConnection}
                      disabled={isTestingConnection}
                      className="w-full py-4 rounded-2xl font-bold text-sm tracking-wide uppercase flex items-center justify-center gap-3 transition-all bg-blue-600 text-white hover:bg-blue-700 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isTestingConnection ? (
                        <>
                          <RefreshCcw className="w-4 h-4 animate-spin" />
                          Test en cours...
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          Tester la connexion
                        </>
                      )}
                    </button>

                    {connectionTestResult && (
                      <div className={`p-4 rounded-xl border ${connectionTestResult.ok ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                        <p className={`text-sm font-bold ${connectionTestResult.ok ? 'text-green-700' : 'text-red-700'}`}>
                          {connectionTestResult.ok ? '✅ Connexion réussie!' : `❌ Échec: ${connectionTestResult.error}`}
                        </p>
                      </div>
                    )}

                    <p className="text-[10px] text-slate-400 font-medium leading-relaxed italic text-center">
                      Note: Vos identifiants sont stockés de manière sécurisée sur le serveur avec chiffrement AES-256-GCM. La clé Service Role n'est jamais renvoyée au client après l'enregistrement initial.
                    </p>
                  </div>
                </section>
              ) : (
                <section className="bg-white p-8 rounded-3xl border border-slate-200 shadow-xl shadow-slate-200/50 relative overflow-hidden">
                  <div className="flex items-center justify-between mb-8">
                    <h3 className="text-xl font-black text-slate-800 flex items-center gap-3">
                      <div className={`p-2 rounded-lg ${activeTemplate.color}`}>
                        <activeTemplate.icon className="w-5 h-5 text-white" />
                      </div>
                      {activeTemplate.label}
                    </h3>
                  </div>

                  <div className="space-y-2 mb-8">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Sélectionner un hôtel</label>
                    <select
                      value={selectedHotelId}
                      onChange={handleHotelSelect}
                      className="w-full bg-slate-50 border-2 border-slate-100 rounded-xl px-4 py-3 text-sm font-bold focus:border-blue-500 focus:bg-white outline-none transition-all appearance-none"
                    >
                      <option value="new">-- Nouveau / Manuel --</option>
                      {hotels.map(h => (
                        <option key={h.id} value={h.hotel_id}>
                          {h.hotel_name} ({h.hotel_id})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-5 mb-8">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Code Interne</label>
                      <input
                        type="text"
                        placeholder="ex: H2258"
                        value={hotelId}
                        onChange={e => setHotelId(e.target.value)}
                        className="w-full bg-slate-50 border-2 border-slate-100 rounded-xl px-4 py-3 text-sm font-bold focus:border-blue-500 focus:bg-white outline-none transition-all"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Nom de l'hôtel</label>
                      <input
                        type="text"
                        placeholder="ex: Folkestone Opéra"
                        value={hotelName}
                        onChange={e => setHotelName(e.target.value)}
                        className="w-full bg-slate-50 border-2 border-slate-100 rounded-xl px-4 py-3 text-sm font-bold focus:border-blue-500 focus:bg-white outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div className="mb-8">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1 mb-2 block">Source Report (.xlsx)</label>
                    <div className="relative group">
                      <input
                        type="file"
                        accept=".xlsx"
                        onChange={handleFileChange}
                        className="absolute inset-0 opacity-0 cursor-pointer z-10"
                      />
                      <div className={`p-10 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center transition-all duration-300 ${selectedFile ? 'border-green-400 bg-green-50/50' : 'border-slate-200 group-hover:border-blue-400 bg-slate-50'}`}>
                        <div className={`p-4 rounded-full mb-4 transition-transform group-hover:scale-110 ${selectedFile ? 'bg-green-100 text-green-600' : 'bg-white shadow-sm text-slate-300'}`}>
                          <Upload className="w-8 h-8" />
                        </div>
                        <p className={`text-sm font-bold text-center ${selectedFile ? 'text-green-700' : 'text-slate-600'}`}>
                          {selectedFile ? selectedFile.name : 'Select target Excel file'}
                        </p>
                        <p className="text-[10px] text-slate-400 mt-2 font-medium uppercase tracking-widest">Excel Open XML only</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl mb-8 border border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-lg ${isDryRun ? 'bg-amber-100 text-amber-600' : 'bg-slate-200 text-slate-500'}`}>
                        <ShieldAlert className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-black text-slate-800">Dry Run Execution</p>
                        <p className="text-[10px] text-slate-400 font-bold uppercase tracking-tight">Simulate without writing to DB</p>
                      </div>
                    </div>
                    <button
                      onClick={() => setIsDryRun(!isDryRun)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${isDryRun ? 'bg-amber-500' : 'bg-slate-300'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${isDryRun ? 'translate-x-6' : 'translate-x-1'}`} />
                    </button>
                  </div>

                  <button
                    disabled={!selectedFile || isProcessing}
                    onClick={runIngest}
                    className={`w-full py-5 rounded-2xl font-black text-sm tracking-widest uppercase flex items-center justify-center gap-3 transition-all ${isProcessing || !selectedFile ? 'bg-slate-100 text-slate-400 cursor-not-allowed' : isDryRun ? 'bg-amber-600 text-white hover:bg-amber-700' : 'bg-slate-900 text-white hover:bg-black active:scale-[0.98] shadow-2xl shadow-slate-900/20'}`}
                  >
                    {isProcessing ? <RefreshCcw className="w-5 h-5 animate-spin" /> : isDryRun ? <Eye className="w-5 h-5" /> : <Database className="w-5 h-5" />}
                    {isProcessing ? 'Executing Protocol...' : isDryRun ? 'Preview Normalization' : 'Initialize Pipeline'}
                  </button>
                </section>
              )}

              {lastResult && template !== 'settings' && (
                <section className="bg-white p-8 rounded-3xl border border-slate-200 shadow-xl shadow-slate-200/50 animate-in fade-in slide-in-from-bottom-6 duration-500">
                  <div className="flex items-center justify-between mb-8">
                    <h3 className="text-xl font-black text-slate-800">Pipeline Telemetry</h3>
                    <div className={`flex items-center gap-2 px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest ${lastResult.errors.length > 0 ? 'bg-red-50 text-red-600 border border-red-100' : 'bg-green-50 text-green-600 border border-green-100'}`}>
                      {lastResult.errors.length > 0 ? 'Failed' : 'Validated'}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4 mb-8">
                    <div className="p-5 bg-blue-50/50 rounded-2xl border border-blue-100/50">
                      <p className="text-3xl font-black text-blue-700">{lastResult.rowsInserted}</p>
                      <p className="text-[10px] font-bold text-blue-500 uppercase tracking-widest mt-1">Ingested</p>
                    </div>
                    <div className="p-5 bg-amber-50/50 rounded-2xl border border-amber-100/50">
                      <p className="text-3xl font-black text-amber-700">{lastResult.coercedValues}</p>
                      <p className="text-[10px] font-bold text-amber-500 uppercase tracking-widest mt-1">Coerced</p>
                    </div>
                    <div className="p-5 bg-slate-50 rounded-2xl border border-slate-100">
                      <p className="text-3xl font-black text-slate-700">{lastResult.rowsSkipped}</p>
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-1">Skipped</p>
                    </div>
                  </div>

                  {lastResult.warnings.length > 0 && (
                    <div className="p-6 bg-slate-50 rounded-2xl border border-slate-100 space-y-3 mb-4">
                      <div className="flex items-center gap-2 text-slate-700 font-black text-[10px] uppercase tracking-widest">
                        <ShieldAlert className="w-4 h-4 text-amber-500" /> Normalization Alerts ({lastResult.warnings.length})
                      </div>
                      <div className="max-h-40 overflow-y-auto space-y-2 scrollbar-hide">
                        {lastResult.warnings.map((w, i) => (
                          <div key={i} className="text-[10px] font-bold text-slate-500 bg-white p-3 rounded-xl border border-slate-100 flex justify-between gap-4">
                            <span className="text-slate-400">Row {w.rowNumber}</span>
                            <span className="text-right truncate flex-1">{w.message}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {lastResult.errors.length > 0 && (
                    <div className="p-6 bg-red-50 rounded-2xl border border-red-100 space-y-3">
                      <div className="flex items-center gap-2 text-red-700 font-black text-xs uppercase tracking-widest">
                        <AlertCircle className="w-4 h-4" /> System Errors
                      </div>
                      <div className="space-y-2">
                        {lastResult.errors.map((err, i) => (
                          <div key={i} className="text-xs text-red-600/80 bg-white/50 p-2 rounded-lg font-medium">{err}</div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>

            {/* History/Audit */}
            <div className="xl:col-span-7">
              <section className="bg-white rounded-3xl border border-slate-200 shadow-xl shadow-slate-200/50 overflow-hidden h-full flex flex-col">
                <div className="p-8 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                  <div>
                    <h3 className="text-xl font-black text-slate-800 flex items-center gap-3 tracking-tight">
                      <Clock className="w-6 h-6 text-slate-400" />
                      Audit Log
                    </h3>
                    <p className="text-xs text-slate-500 font-medium mt-1 uppercase tracking-widest">Historical Pipeline Performance</p>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto scrollbar-hide">
                  {history.length === 0 ? (
                    <div className="p-32 flex flex-col items-center justify-center text-slate-300">
                      <FileSpreadsheet className="w-20 h-20 mb-6 stroke-1 opacity-20 text-slate-900" />
                      <p className="text-slate-400 font-bold tracking-tight uppercase text-[10px] tracking-[0.2em]">Awaiting system signals</p>
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 bg-white/95 backdrop-blur-sm border-b border-slate-200 z-10">
                        <tr>
                          <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Timestamp</th>
                          <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Source</th>
                          <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Metrics</th>
                          <th className="px-8 py-5 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Protocol</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {history.map((run, i) => {
                          const runTemplate = TEMPLATES.find(t => t.id === run.template) || TEMPLATES[0];
                          return (
                            <tr key={i} className="hover:bg-slate-50 transition-colors group">
                              <td className="px-8 py-6">
                                <p className="text-xs font-bold text-slate-800">{new Date(run.started_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                                <p className="text-[10px] text-slate-400 font-medium uppercase tracking-tighter">{new Date(run.started_at).toLocaleDateString()}</p>
                              </td>
                              <td className="px-8 py-6">
                                <p className="text-sm font-black text-slate-800 truncate max-w-[180px]">{run.source_file_name}</p>
                                <div className="flex items-center gap-2 mt-1">
                                  <span className={`inline-block px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-widest ${runTemplate.color} text-white`}>{run.template}</span>
                                  {run.is_dry_run && <span className="bg-amber-100 text-amber-700 px-2 py-0.5 rounded-md text-[9px] font-black uppercase">Dry Run</span>}
                                </div>
                              </td>
                              <td className="px-8 py-6">
                                <div className="flex items-baseline gap-1">
                                  <span className="text-lg font-black text-slate-900 leading-none">{run.meta?.summary?.rowsInserted || 0}</span>
                                  <span className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">Rows</span>
                                </div>
                                <p className="text-[9px] text-amber-500 font-bold uppercase tracking-widest mt-1">{run.meta?.summary?.coercedValues || 0} coerced</p>
                              </td>
                              <td className="px-8 py-6">
                                {run.status === 'success' ? (
                                  <div className="inline-flex items-center gap-1.5 text-green-600 bg-green-50 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest border border-green-100">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Normal
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1.5 text-red-600 bg-red-50 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest border border-red-100">
                                    <AlertCircle className="w-3.5 h-3.5" /> Abort
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
