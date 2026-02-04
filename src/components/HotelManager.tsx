import React, { useState, useEffect } from 'react';
import { Plus, Edit2, Trash2, X, Check, Search, Hotel as HotelIcon, AlertCircle } from 'lucide-react';

interface Hotel {
    id: number;
    hotel_id: string;
    hotel_name: string;
}

interface HotelManagerProps {
    onUpdate?: () => void;
}

export default function HotelManager({ onUpdate }: HotelManagerProps) {
    const [hotels, setHotels] = useState<Hotel[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState('');

    // Form state
    const [isAdding, setIsAdding] = useState(false);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [formData, setFormData] = useState({ hotel_id: '', hotel_name: '' });

    const fetchHotels = async () => {
        setIsLoading(true);
        try {
            const res = await fetch('/api/hotels');
            if (!res.ok) throw new Error('Failed to fetch hotels');
            const data = await res.json();
            setHotels(data);
        } catch (err: any) {
            setError(err.message);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchHotels();
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const url = editingId ? `/api/hotels/${editingId}` : '/api/hotels';
        const method = editingId ? 'PUT' : 'POST';

        try {
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            });
            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || 'Operation failed');
            }

            setFormData({ hotel_id: '', hotel_name: '' });
            setIsAdding(false);
            setEditingId(null);
            fetchHotels();
            if (onUpdate) onUpdate();
        } catch (err: any) {
            alert(`Error: ${err.message}`);
        }
    };

    const handleDelete = async (id: number) => {
        if (!confirm('Are you sure you want to delete this hotel?')) return;
        try {
            const res = await fetch(`/api/hotels/${id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error('Failed to delete hotel');
            fetchHotels();
            if (onUpdate) onUpdate();
        } catch (err: any) {
            alert(`Error: ${err.message}`);
        }
    };

    const startEdit = (hotel: Hotel) => {
        setEditingId(hotel.id);
        setFormData({ hotel_id: hotel.hotel_id, hotel_name: hotel.hotel_name });
        setIsAdding(true);
    };

    const filteredHotels = hotels.filter(h =>
        h.hotel_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        h.hotel_id.toLowerCase().includes(searchTerm.toLowerCase())
    );

    return (
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="p-8 border-b border-slate-100 bg-slate-50/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h3 className="text-xl font-black text-slate-800 flex items-center gap-3">
                        <HotelIcon className="w-6 h-6 text-blue-500" />
                        Gestion des Hôtels
                    </h3>
                    <p className="text-xs text-slate-500 font-medium mt-1 uppercase tracking-widest">Ajouter, modifier ou supprimer des propriétés</p>
                </div>

                <button
                    onClick={() => { setIsAdding(!isAdding); setEditingId(null); setFormData({ hotel_id: '', hotel_name: '' }); }}
                    className="flex items-center gap-2 bg-slate-900 text-white px-4 py-2.5 rounded-xl font-bold text-xs hover:bg-black transition-all active:scale-95"
                >
                    {isAdding ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                    {isAdding ? 'Annuler' : 'Ajouter un Hôtel'}
                </button>
            </div>

            {isAdding && (
                <div className="p-8 bg-blue-50/30 border-b border-blue-100 animate-in slide-in-from-top duration-300">
                    <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Code Interne</label>
                            <input
                                type="text"
                                required
                                placeholder="ex: H2258"
                                value={formData.hotel_id}
                                onChange={e => setFormData({ ...formData, hotel_id: e.target.value })}
                                className="w-full bg-white border-2 border-slate-100 rounded-xl px-4 py-2.5 text-sm font-bold focus:border-blue-500 outline-none transition-all"
                            />
                        </div>
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">Nom de l'hôtel</label>
                            <input
                                type="text"
                                required
                                placeholder="ex: Folkestone Opéra"
                                value={formData.hotel_name}
                                onChange={e => setFormData({ ...formData, hotel_name: e.target.value })}
                                className="w-full bg-white border-2 border-slate-100 rounded-xl px-4 py-2.5 text-sm font-bold focus:border-blue-500 outline-none transition-all"
                            />
                        </div>
                        <div className="flex items-end">
                            <button
                                type="submit"
                                className="w-full bg-blue-600 text-white py-2.5 rounded-xl font-black text-xs uppercase tracking-widest hover:bg-blue-700 transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-200"
                            >
                                <Check className="w-4 h-4" />
                                {editingId ? 'Enregistrer' : 'Confirmer l\'ajout'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            <div className="p-4 bg-slate-50/30 border-b border-slate-100">
                <div className="relative">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                        type="text"
                        placeholder="Rechercher par nom ou code..."
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-xl pl-12 pr-4 py-2.5 text-xs font-bold focus:border-blue-500 outline-none transition-all"
                    />
                </div>
            </div>

            <div className="overflow-x-auto">
                <table className="w-full text-left">
                    <thead>
                        <tr className="bg-slate-50/80 border-b border-slate-100">
                            <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">ID</th>
                            <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Code Interne</th>
                            <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em]">Nom</th>
                            <th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {isLoading ? (
                            <tr>
                                <td colSpan={4} className="px-8 py-12 text-center text-slate-400 font-bold text-xs uppercase animate-pulse">
                                    Chargement de la base hôtelière...
                                </td>
                            </tr>
                        ) : filteredHotels.length === 0 ? (
                            <tr>
                                <td colSpan={4} className="px-8 py-12 text-center text-slate-300">
                                    <HotelIcon className="w-12 h-12 mx-auto mb-4 opacity-10" />
                                    <p className="text-xs font-bold uppercase tracking-widest">Aucun hôtel trouvé</p>
                                </td>
                            </tr>
                        ) : filteredHotels.map(hotel => (
                            <tr key={hotel.id} className="hover:bg-slate-50/50 transition-colors group">
                                <td className="px-8 py-5 text-[10px] font-mono font-bold text-slate-400">#{hotel.id}</td>
                                <td className="px-8 py-5">
                                    <span className="bg-slate-100 text-slate-600 px-2 py-1 rounded-md font-black text-[10px] uppercase">{hotel.hotel_id}</span>
                                </td>
                                <td className="px-8 py-5 text-sm font-black text-slate-800">{hotel.hotel_name}</td>
                                <td className="px-8 py-5 text-right">
                                    <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button
                                            onClick={() => startEdit(hotel)}
                                            className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                                        >
                                            <Edit2 className="w-4 h-4" />
                                        </button>
                                        <button
                                            onClick={() => handleDelete(hotel.id)}
                                            className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
