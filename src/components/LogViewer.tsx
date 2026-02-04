import React, { useState, useEffect } from 'react';
import { Clock, AlertCircle, Info, ShieldAlert, ChevronDown, ChevronUp, RefreshCcw, Database } from 'lucide-react';

interface Log {
    id: number;
    timestamp: string;
    level: 'info' | 'warning' | 'error';
    message: string;
    details: any;
    source: string;
}

export default function LogViewer() {
    const [logs, setLogs] = useState<Log[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [expandedId, setExpandedId] = useState<number | null>(null);

    const fetchLogs = async () => {
        setIsLoading(true);
        try {
            const res = await fetch('/api/logs?limit=50');
            if (!res.ok) throw new Error('Failed to fetch logs');
            const data = await res.json();
            setLogs(data);
        } catch (err) {
            console.error(err);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchLogs();
        const interval = setInterval(fetchLogs, 30000); // Auto-refresh every 30s
        return () => clearInterval(interval);
    }, []);

    const getLevelStyles = (level: string) => {
        switch (level) {
            case 'error': return 'bg-red-50 text-red-700 border-red-100';
            case 'warning': return 'bg-amber-50 text-amber-700 border-amber-100';
            default: return 'bg-blue-50 text-blue-700 border-blue-100';
        }
    };

    const getLevelIcon = (level: string) => {
        switch (level) {
            case 'error': return <AlertCircle className="w-4 h-4" />;
            case 'warning': return <ShieldAlert className="w-4 h-4" />;
            default: return <Info className="w-4 h-4" />;
        }
    };

    return (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden h-full flex flex-col">
            <div className="p-8 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                <div>
                    <h3 className="text-xl font-black text-slate-800 flex items-center gap-3">
                        <Clock className="w-6 h-6 text-slate-400" />
                        Rapport Log Système
                    </h3>
                    <p className="text-xs text-slate-500 font-medium mt-1 uppercase tracking-widest">Audit en temps réel des opérations ETL</p>
                </div>
                <button
                    onClick={fetchLogs}
                    disabled={isLoading}
                    className="p-3 rounded-xl bg-white border border-slate-200 text-slate-400 hover:text-blue-600 hover:border-blue-200 transition-all active:scale-90"
                >
                    <RefreshCcw className={`w-5 h-5 ${isLoading ? 'animate-spin' : ''}`} />
                </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-[#F8FAFC]">
                {logs.length === 0 && !isLoading ? (
                    <div className="py-20 flex flex-col items-center justify-center text-slate-300">
                        <Database className="w-16 h-16 mb-4 opacity-10" />
                        <p className="text-xs font-black uppercase tracking-widest">Aucun log enregistré</p>
                    </div>
                ) : (
                    logs.map(log => (
                        <div
                            key={log.id}
                            className={`rounded-2xl border transition-all duration-300 ${getLevelStyles(log.level)} overflow-hidden`}
                        >
                            <div
                                className="p-4 cursor-pointer flex items-center gap-4"
                                onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                            >
                                <div className="flex-shrink-0">{getLevelIcon(log.level)}</div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-black truncate">{log.message}</p>
                                    <div className="flex items-center gap-2 mt-1">
                                        <span className="text-[10px] font-bold opacity-60 uppercase tracking-tight">
                                            {new Date(log.timestamp).toLocaleTimeString()}
                                        </span>
                                        <span className="text-[10px] opacity-30">•</span>
                                        <span className="text-[10px] font-bold opacity-60 uppercase tracking-tight">{log.source}</span>
                                    </div>
                                </div>
                                {log.details && (
                                    <div className="opacity-40">
                                        {expandedId === log.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                                    </div>
                                )}
                            </div>

                            {expandedId === log.id && log.details && (
                                <div className="px-12 pb-4 pt-0 animate-in slide-in-from-top-2 duration-200">
                                    <div className="bg-white/50 rounded-xl p-4 border border-black/5">
                                        <pre className="text-[10px] font-mono whitespace-pre-wrap break-all opacity-80">
                                            {JSON.stringify(log.details, null, 2)}
                                        </pre>
                                    </div>
                                </div>
                            )}
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
