import { type FormEvent, useState } from 'react';
import { AiOutlineSchedule } from 'react-icons/ai';
import { useAuth } from '../context/AuthContext';
import { useAulas, type CriarAulaDTO } from '../hooks/useAulas';

interface ModalAgendarAulaProps {
    isOpen: boolean;
    onClose: () => void;
    dataInicial: Date;
    onSuccess?: () => void;
}

interface ModalAgendarAulaContentProps {
    onClose: () => void;
    dataInicial: Date;
    onSuccess?: () => void;
}

function formatDateInput(date: Date): string {
    const ano = date.getFullYear();
    const mes = String(date.getMonth() + 1).padStart(2, '0');
    const dia = String(date.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

function ModalAgendarAulaContent({ onClose, dataInicial, onSuccess }: ModalAgendarAulaContentProps) {
    const { user } = useAuth();
    const isCoordenador = user?.cargo === 'COORDENADOR';
    const isProfessor = user?.cargo === 'PROFESSOR';

    const { criarAula, isCreating, error, professores } = useAulas({
        enableProfessores: isCoordenador,
    });

    const [titulo, setTitulo] = useState('');
    const [local, setLocal] = useState('');
    const [descricao, setDescricao] = useState('');
    const [data, setData] = useState(() => formatDateInput(dataInicial));
    const [hora, setHora] = useState('08:00');
    const [professorId, setProfessorId] = useState(() => (isProfessor && user?.id ? user.id : ''));

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();

        if (!titulo || !local || !data || !hora || !professorId) {
            alert('Preencha todos os campos obrigatórios.');
            return;
        }

        // Montar a string ISO "YYYY-MM-DDTHH:mm:00" e então new Date()
        // O Date assume o timezone local, e o toISOString converte para UTC
        // compatível com o Prisma e o DTO
        const dateString = `${data}T${hora}:00`;
        const dateObj = new Date(dateString);

        const dto: CriarAulaDTO = {
            titulo,
            local,
            descricao,
            dataHora: dateObj.toISOString(),
            status: 'AGENDADA',
            professorId,
        };

        try {
            await criarAula(dto);
            onSuccess?.();
            onClose();
        } catch {
            // Erro já tratado no hook, apenas evita o fechamento
        }
    };

    return (
        <div className="cal-modal-overlay flex items-center justify-center z-50 fixed inset-0 bg-black bg-opacity-50" onClick={onClose}>
            <div className="cal-modal w-full max-w-md bg-white rounded-xl shadow-2xl p-6" onClick={(e) => e.stopPropagation()}>
                <div className="flex justify-between items-center mb-4">
                    <h3 className="text-xl font-bold text-gray-800">Agendar Nova Aula</h3>
                    <button onClick={onClose} aria-label="Fechar" className="cursor-pointer text-gray-500 hover:text-gray-800 text-2xl font-bold">&times;</button>
                </div>

                {error && (
                    <div className="mb-4 p-3 bg-red-100 text-red-700 rounded-md border border-red-200 text-sm">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    <div>
                        <label htmlFor="agendar-titulo" className="block text-sm font-medium text-black mb-1">
                            Título da Aula * <span className="text-xs text-gray-500">{titulo.length}/30</span>
                        </label>
                        <input
                            id="agendar-titulo"
                            type="text"
                            value={titulo}
                            onChange={(e) => setTitulo(e.target.value)}
                            required
                            className="w-full p-2 border text-black border-gray-300 rounded-md focus:ring-brand-purple focus:border-brand-purple outline-none"
                            placeholder="Ex: Treinamento Funcional"
                            maxLength={30}
                        />
                    </div>

                    <div>
                        <label htmlFor="agendar-local" className="block text-sm font-medium text-black mb-1">
                            Local * <span className="text-xs text-gray-500">{local.length}/50</span>
                        </label>
                        <input
                            id="agendar-local"
                            type="text"
                            value={local}
                            onChange={(e) => setLocal(e.target.value)}
                            required
                            className="w-full p-2 border text-black border-gray-300 rounded-md focus:ring-brand-purple focus:border-brand-purple outline-none"
                            placeholder="Ex: Sala 1"
                            maxLength={50}
                        />
                    </div>

                    <div>
                        <label htmlFor="agendar-descricao" className="block text-sm font-medium text-black mb-1">
                            Descrição <span className="text-xs text-gray-500">{descricao.length}/140</span>
                        </label>
                        <textarea
                            id="agendar-descricao"
                            value={descricao}
                            onChange={(e) => setDescricao(e.target.value)}
                            className="w-full p-2 border text-black border-gray-300 rounded-md focus:ring-brand-purple focus:border-brand-purple outline-none"
                            placeholder="Ex: Treinamento Funcional"
                            maxLength={140}
                        />
                    </div>
                    <div className="flex gap-4">
                        <div className="flex-1">
                            <label htmlFor="agendar-data" className="block text-sm font-medium text-black mb-1">Data *</label>
                            <input
                                id="agendar-data"
                                type="date"
                                value={data}
                                onChange={(e) => setData(e.target.value)}
                                required
                                className="w-full p-2 border text-black border-gray-300 rounded-md focus:ring-brand-purple focus:border-brand-purple outline-none"
                            />
                        </div>
                        <div className="flex-1">
                            <label htmlFor="agendar-hora" className="block text-sm font-medium text-black mb-1">Horário *</label>
                            <input
                                id="agendar-hora"
                                type="time"
                                value={hora}
                                onChange={(e) => setHora(e.target.value)}
                                required
                                className="w-full p-2 border text-black border-gray-300 rounded-md focus:ring-brand-purple focus:border-brand-purple outline-none"
                            />
                        </div>
                    </div>

                    {isCoordenador && (
                        <div>
                            <label htmlFor="agendar-professor" className="block text-sm font-medium text-black mb-1">Professor *</label>
                            <select
                                id="agendar-professor"
                                value={professorId}
                                onChange={(e) => setProfessorId(e.target.value)}
                                required
                                className="w-full p-2 border text-black border-gray-300 rounded-md focus:ring-brand-purple focus:border-brand-purple outline-none bg-white"
                            >
                                <option value="" disabled>Selecione um professor</option>
                                {professores.map((prof) => (
                                    <option key={prof.id} value={prof.id}>{prof.nome}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div className="mt-4 flex justify-end gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="cursor-pointer px-4 py-2 border border-gray-300 text-black rounded-md hover:bg-red-300 transition-colors font-medium"
                            disabled={isCreating}
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={isCreating}
                            className="cursor-pointer px-4 py-2 bg-brand-purple text-brand-white rounded-md hover:bg-brand-purple-hover transition-colors disabled:opacity-70 disabled:cursor-wait font-medium flex items-center justify-center min-w-30"
                        >
                            {isCreating ? <AiOutlineSchedule className="mr-2 animate-spin" /> : <AiOutlineSchedule className="mr-2" />}
                            Agendar
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default function ModalAgendarAula({ isOpen, onClose, dataInicial, onSuccess }: ModalAgendarAulaProps) {
    const { user } = useAuth();

    if (!isOpen) return null;

    return (
        <ModalAgendarAulaContent
            key={`${dataInicial.toISOString()}-${user?.id ?? ''}`}
            onClose={onClose}
            dataInicial={dataInicial}
            onSuccess={onSuccess}
        />
    );
}
